import { Cell, Legend, Pie, PieChart, Tooltip } from "recharts";
import { CHART_COLORS, formatCurrency } from "./chartUtils";

function FinancialPieChart({ data }) {
  return (
    <PieChart>
      <Pie
        data={data}
        dataKey="value"
        nameKey="label"
        cx="50%"
        cy="46%"
        innerRadius={52}
        outerRadius={88}
        paddingAngle={3}
        label={({ percent }) => `${(percent * 100).toFixed(0)}%`}
        labelLine={false}
      >
        {data.map((item, index) => (
          <Cell
            key={`${item.label}-${index}`}
            fill={CHART_COLORS[index % CHART_COLORS.length]}
            stroke="none"
          />
        ))}
      </Pie>
      <Tooltip formatter={(value) => formatCurrency(value)} />
      <Legend verticalAlign="bottom" height={36} />
    </PieChart>
  );
}

export default FinancialPieChart;
