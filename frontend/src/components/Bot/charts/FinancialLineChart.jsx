import { Line, LineChart } from "recharts";
import FinancialChartAxes from "./FinancialChartAxes";

function FinancialLineChart({ data, metric, color }) {
  return (
    <LineChart data={data} margin={{ top: 12, right: 12, bottom: 4, left: 4 }}>
      <FinancialChartAxes />
      <Line
        type="monotone"
        dataKey="value"
        name={metric}
        stroke={color}
        strokeWidth={3}
        dot={{ r: 3, fill: color, strokeWidth: 0 }}
        activeDot={{ r: 5 }}
      />
    </LineChart>
  );
}

export default FinancialLineChart;
