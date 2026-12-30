const { runSelect } = require("./queryTool");

async function getAggregatedData({
  metric,
  groupBy,
  startDate,
  endDate,
  grouped = false,
  userUuid
}) {

  const metrics = {
    ingresos: "SUM(CASE WHEN tipo = 'ingreso' THEN cantidad ELSE 0 END)",
    gastos: "SUM(CASE WHEN tipo = 'gasto' THEN cantidad ELSE 0 END)",
    balance: `
      SUM(CASE WHEN tipo = 'ingreso' THEN cantidad ELSE 0 END)
      -
      SUM(CASE WHEN tipo = 'gasto' THEN cantidad ELSE 0 END)
    `
  };

  const groups = {
    mes: "DATE_FORMAT(fecha, '%Y-%m')",
    categoria: "categoria",
    ano: "YEAR(fecha)"
  };

  if (!Object.hasOwn(metrics, metric)) {
    throw new Error("Métrica no válida");
  }

  if (!Object.hasOwn(groups, groupBy)) {
    throw new Error("Agrupación no válida");
  }
  if (!userUuid) {
    throw new Error("No se pudo identificar al usuario autenticado");
  }
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(startDate) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(endDate) ||
    startDate > endDate
  ) {
    throw new Error("El rango de fechas no es válido");
  }

  const groupedMetrics = `
      SUM(CASE WHEN tipo = 'ingreso' THEN cantidad ELSE 0 END) AS ingresos,
      SUM(CASE WHEN tipo = 'gasto' THEN cantidad ELSE 0 END) AS gastos
  `;
  const sql = `
    SELECT
      ${groups[groupBy]} AS label,
      ${grouped ? groupedMetrics : `${metrics[metric]} AS value`}
    FROM registros
    WHERE user = ?
      AND fecha >= ?
      AND fecha <= ?
    GROUP BY ${groups[groupBy]}
    ORDER BY label ASC
  `;

  const { rows } = await runSelect(sql, [userUuid, startDate, endDate]);

  return rows.map((row) => ({
    label: String(row.label ?? "Sin categoría"),
    ...(grouped
      ? {
          ingresos: Number(row.ingresos),
          gastos: Number(row.gastos),
        }
      : { value: Number(row.value) }),
  }));
}

module.exports = {
  getAggregatedData
};