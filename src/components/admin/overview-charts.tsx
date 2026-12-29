"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export interface DailyPoint {
  day: string;
  revenue: number;
  orders: number;
}

const tooltipStyle = {
  borderRadius: 8,
  border: "1px solid #DFE6EF",
  fontSize: 12,
  color: "#0F172A",
};

export function RevenueChart({ data }: { data: DailyPoint[] }) {
  return (
    <div className="h-64 w-full" role="img" aria-label="Revenue for the last 14 days">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
          <defs>
            <linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1A5FF5" stopOpacity={0.28} />
              <stop offset="100%" stopColor="#1A5FF5" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#DFE6EF" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="day" tick={{ fontSize: 11, fill: "#5B6B82" }} tickLine={false} axisLine={false} />
          <YAxis
            tick={{ fontSize: 11, fill: "#5B6B82" }}
            tickLine={false}
            axisLine={false}
            width={56}
            tickFormatter={(value: number) => (value >= 1_000_000 ? `${(value / 1_000_000).toFixed(1)}jt` : `${Math.round(value / 1000)}rb`)}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            formatter={(value) => [`Rp ${Number(value).toLocaleString("id-ID")}`, "Revenue"]}
            labelFormatter={(label) => `Day ${label}`}
          />
          <Area type="monotone" dataKey="revenue" stroke="#1A5FF5" strokeWidth={2} fill="url(#revenueFill)" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function OrdersChart({ data }: { data: DailyPoint[] }) {
  return (
    <div className="h-64 w-full" role="img" aria-label="Orders placed for the last 14 days">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="#DFE6EF" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="day" tick={{ fontSize: 11, fill: "#5B6B82" }} tickLine={false} axisLine={false} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#5B6B82" }} tickLine={false} axisLine={false} width={32} />
          <Tooltip contentStyle={tooltipStyle} formatter={(value) => [Number(value), "Orders"]} />
          <Bar dataKey="orders" fill="#1A5FF5" radius={[4, 4, 0, 0]} maxBarSize={22} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
