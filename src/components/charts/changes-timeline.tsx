"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import type { TimelinePoint } from "@/lib/changes/timeline";

const axisTick = { fill: "var(--muted-foreground)", fontSize: 11 } as const;

/**
 * Gráfico de cambios por día (F4-08). `accessibilityLayer` deja el SVG
 * enfocable y recorre los puntos con las flechas, mostrando el tooltip.
 * La tabla `sr-only` da el mismo dato como texto para lectores de pantalla.
 */
export function ChangesTimeline({ data }: { data: TimelinePoint[] }) {
  return (
    <div className="border-border bg-card rounded-xl border p-4">
      <div className="h-64 w-full" data-testid="changes-chart">
        <ResponsiveContainer height="100%" width="100%">
          <BarChart
            accessibilityLayer
            data={data}
            margin={{ top: 8, right: 8, bottom: 8, left: 8 }}
          >
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
            <XAxis
              axisLine={false}
              dataKey="label"
              interval="preserveStartEnd"
              stroke="var(--border)"
              tick={axisTick}
              tickLine={false}
            />
            <YAxis
              allowDecimals={false}
              axisLine={false}
              stroke="var(--border)"
              tick={axisTick}
              tickLine={false}
              width={32}
            />
            <Tooltip
              contentStyle={{
                background: "var(--popover)",
                border: "1px solid var(--border)",
                borderRadius: "var(--radius-md)",
                color: "var(--popover-foreground)",
                fontSize: "0.75rem",
              }}
              cursor={{ fill: "var(--muted)" }}
              itemStyle={{ color: "var(--popover-foreground)" }}
              labelStyle={{ color: "var(--muted-foreground)" }}
            />
            <Bar dataKey="total" fill="var(--primary)" name="Cambios" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <table className="sr-only">
        <caption>Cambios detectados por día</caption>
        <thead>
          <tr>
            <th scope="col">Día</th>
            <th scope="col">Cambios</th>
          </tr>
        </thead>
        <tbody>
          {data.map((point) => (
            <tr key={point.date}>
              <th scope="row">{point.label}</th>
              <td>{point.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
