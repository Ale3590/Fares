const pool = require('../config/db');  

// ====================================================
// 🧾 POST /api/ventas - Crear venta (módulo facturación)
// ====================================================
const createVenta = async (req, res) => {
  const { cliente_id, items, total } = req.body;
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Generar número secuencial (FAC-001, FAC-002, etc.)
    const seqRes = await client.query(`
      SELECT COALESCE(MAX(CAST(SUBSTRING(numero_venta FROM 5) AS INTEGER)), 0) + 1 AS next
      FROM ventas
      WHERE numero_venta LIKE 'FAC-%'
    `);
    const nextNum = seqRes.rows[0].next.toString().padStart(3, '0');
    const numero_venta = `FAC-${nextNum}`;

    // Insertar cabecera
    const ventaRes = await client.query(
      `INSERT INTO ventas (numero_venta, cliente_id, total) 
       VALUES ($1, $2, $3) 
       RETURNING id, numero_venta`,
      [numero_venta, cliente_id, total]
    );
    const ventaId = ventaRes.rows[0].id;

    // Insertar detalles
    for (const item of items) {
      await client.query(
        `INSERT INTO ventas_detalle (venta_id, producto_id, cantidad, descuento, precio) 
         VALUES ($1, $2, $3, $4, $5)`,
        [ventaId, item.producto_id, item.cantidad, item.descuento, item.precio]
      );
    }

    await client.query('COMMIT');
    res.status(201).json({ 
      message: 'Venta creada exitosamente', 
      numero_venta, 
      id: ventaId, 
      total 
    });

  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ Error createVenta:', err);
    res.status(400).json({ message: err.message || 'Error al crear venta' });
  } finally {
    client.release();
  }
};

// ====================================================
// 💳 POST /api/ventas/pos - Crear venta desde POS
// ====================================================
const createVentaPOS = async (req, res) => {
  const { nit, nombre, items, total } = req.body;
  const client = await pool.connect();

  try {
    if (!nit || !nombre) {
      return res.status(400).json({ message: 'Debe ingresar NIT y nombre del cliente' });
    }

    await client.query('BEGIN');

    // Buscar cliente existente o crear uno nuevo
    const clienteRes = await client.query('SELECT id FROM clientes WHERE nit = $1', [nit]);
    let cliente_id;

    if (clienteRes.rows.length > 0) {
      cliente_id = clienteRes.rows[0].id;
    } else {
      const nuevoCliente = await client.query(
        `INSERT INTO clientes (nombre, nit, tipo_pago_id, tipo_precio, activo)
         VALUES ($1, $2, 1, 'publico', true)
         RETURNING id`,
        [nombre.trim(), nit.trim()]
      );
      cliente_id = nuevoCliente.rows[0].id;
    }

    // Generar número de factura secuencial
    const seqRes = await client.query(`
      SELECT COALESCE(MAX(CAST(SUBSTRING(numero_venta FROM 5) AS INTEGER)), 0) + 1 AS next
      FROM ventas
      WHERE numero_venta LIKE 'POS-%'
    `);
    const nextNum = seqRes.rows[0].next.toString().padStart(3, '0');
    const numero_venta = `POS-${nextNum}`;

    // Insertar cabecera (tipo_pago_id = 1 => Contado)
    const ventaRes = await client.query(
      `INSERT INTO ventas (numero_venta, cliente_id, total, estado, tipo_pago_id)
       VALUES ($1, $2, $3, 'PAGADO', 1)
       RETURNING id, numero_venta`,
      [numero_venta, cliente_id, total]
    );
    const ventaId = ventaRes.rows[0].id;

    // Insertar detalles
    for (const item of items) {
      await client.query(
        `INSERT INTO ventas_detalle (venta_id, producto_id, cantidad, descuento, precio) 
         VALUES ($1, $2, $3, $4, $5)`,
        [ventaId, item.producto_id, item.cantidad, item.descuento, item.precio]
      );

      // Actualizar inventario
      await client.query(
        `UPDATE productos SET stock = stock - $1 WHERE id = $2`,
        [item.cantidad, item.producto_id]
      );
    }

    await client.query('COMMIT');
    res.status(201).json({
      message: 'Venta POS (contado) registrada correctamente',
      numero_venta,
      id: ventaId,
      total
    });

  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ Error createVentaPOS:', err);
    res.status(400).json({ message: err.message || 'Error al crear venta POS' });
  } finally {
    client.release();
  }
};

// ====================================================
// 📊 GET /api/ventas - Últimas 50 ventas
// ====================================================
const getVentas = async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT v.id, v.numero_venta, v.total, v.fecha,
             c.nombre AS cliente_nombre
      FROM ventas v
      JOIN clientes c ON v.cliente_id = c.id
      ORDER BY v.fecha DESC
      LIMIT 50
    `);
    res.json(result.rows);
  } catch (err) {
    console.error('❌ Error getVentas:', err);
    res.status(500).json({ message: 'Error al cargar facturas' });
  }
};

// ====================================================
// 📅 GET /api/ventas/semana - Ventas por día de la semana
// ====================================================
const getVentasSemana = async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT TO_CHAR(fecha, 'Dy') AS name, SUM(total) AS ventas
      FROM ventas
      WHERE fecha >= date_trunc('week', CURRENT_DATE)
      GROUP BY TO_CHAR(fecha, 'Dy')
      ORDER BY MIN(fecha)
    `);

    const data = result.rows.map(r => ({
      name: r.name,
      ventas: Number(r.ventas)
    }));

    res.json(data);
  } catch (err) {
    console.error('❌ Error getVentasSemana:', err);
    res.status(500).json({ message: 'Error al obtener ventas de la semana' });
  }
};

module.exports = { 
  createVenta, 
  createVentaPOS, 
  getVentas, 
  getVentasSemana 
};
