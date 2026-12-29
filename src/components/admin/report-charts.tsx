"use client";

import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const tooltipStyle = { borderRadius: 8, border: "1px solid #DFE6EF", fontSize: 12, color: "#0F172A" };
const PIE_COLORS = ["#1A5FF5", "#1E3A8A", "#38BDF8", "#22C55E", "#F59E0B", "#B91C1C", "#94A3B8", "#7C3AED", "#0EA5E9"];

export function SalesTrendChart({ data }: { data: { day: string; revenue: number }[] }) {
  return (
    <div className="h-72 w-full" role="img" aria-label="Daily revenue for the selected period">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
          <CartesianGrid stroke="#DFE6EF" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="day" tick={{ fontSize: 11, fill: "#5B6B82" }} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={24} />
          <YAxis
            tick={{ fontSize: 11, fill: "#5B6B82" }}
            tickLine={false}
            axisLine={false}
            width={56}
            tickFormatter={(value: number) => (value >= 1_000_000 ? `${(value / 1_000_000).toFixed(1)}jt` : `${Math.round(value / 1000)}rb`)}
          />
          <Tooltip contentStyle={tooltipStyle} formatter={(value) => [`Rp ${Number(value).toLocaleString("id-ID")}`, "Revenue"]} />
          <Bar dataKey="revenue" fill="#1A5FF5" radius={[4, 4, 0, 0]} maxBarSize={26} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function StatusPieChart({ data }: { data: { name: string; value: number }[] }) {
  return (
    <div className="h-72 w-full" role="img" aria-label="Order status distribution">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius={52} outerRadius={92} paddingAngle={2} stroke="#fff" strokeWidth={2}>
            {data.map((entry, index) => (
              <Cell key={entry.name} fill={PIE_COLORS[index % PIE_COLORS.length]} />
            ))}
          </Pie>
          <Tooltip contentStyle={tooltipStyle} formatter={(value, name) => [`${Number(value)} orders`, String(name)]} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}
