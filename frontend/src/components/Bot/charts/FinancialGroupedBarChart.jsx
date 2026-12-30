import { Bar, BarChart, Legend } from "recharts";
import FinancialChartAxes from "./FinancialChartAxes";
import { METRIC_COLORS } from "./chartUtils";

function FinancialGroupedBarChart({ data }) {
  return (
    <BarChart data={data} margin={{ top: 12, right: 12, bottom: 4, left: 4 }}>
      <FinancialChartAxes />
      <Legend verticalAlign="top" height={32} />
      <Bar
        dataKey="ingresos"
        name="Ingresos"
        fill={METRIC_COLORS.ingresos}
        radius={[6, 6, 0, 0]}
        maxBarSize={48}
      />
      <Bar
        dataKey="gastos"
        name="Gastos"
        fill={METRIC_COLORS.gastos}
        radius={[6, 6, 0, 0]}
        maxBarSize={48}
      />
    </BarChart>
  );
}

export default FinancialGroupedBarChart;
