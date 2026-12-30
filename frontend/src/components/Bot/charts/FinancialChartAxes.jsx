import { CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";
import { formatCurrency } from "./chartUtils";

const axisProps = {
  tick: { fill: "#64748b", fontSize: 11 },
  axisLine: false,
  tickLine: false,
};

function FinancialChartAxes() {
  return (
    <>
      <CartesianGrid vertical={false} stroke="#e8edf2" />
      <XAxis dataKey="label" {...axisProps} />
      <YAxis
        {...axisProps}
        tickFormatter={(value) => `${Number(value).toLocaleString("es-ES")} €`}
        width={75}
      />
      <Tooltip formatter={(value) => formatCurrency(value)} />
    </>
  );
}

export default FinancialChartAxes;
