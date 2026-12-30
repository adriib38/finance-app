import { Bar, BarChart } from "recharts";
import FinancialChartAxes from "./FinancialChartAxes";

function FinancialBarChart({ data, metric, color }) {
  return (
    <BarChart data={data} margin={{ top: 12, right: 12, bottom: 4, left: 4 }}>
      <FinancialChartAxes />
      <Bar
        dataKey="value"
        name={metric}
        fill={color}
        radius={[6, 6, 0, 0]}
        maxBarSize={48}
      />
    </BarChart>
  );
}

export default FinancialBarChart;
