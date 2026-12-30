export const CHART_COLORS = [
  "#0f766e",
  "#4f46e5",
  "#0891b2",
  "#ca8a04",
  "#db2777",
  "#65a30d",
];

export const METRIC_COLORS = {
  gastos: "#dc2626",
  ingresos: "#16a34a",
  balance: "#2563eb",
};

export const formatCurrency = (value) =>
  `${Number(value || 0).toLocaleString("es-ES", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} €`;
