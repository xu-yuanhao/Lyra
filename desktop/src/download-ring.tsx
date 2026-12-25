import { RadialBarChart, RadialBar, PolarAngleAxis } from "recharts";
export default function DownloadRing({ percent }: { percent: number }) {
  return (
    <RadialBarChart
      width={18}
      height={18}
      innerRadius="62%"
      outerRadius="100%"
      startAngle={90}
      endAngle={-270}
      data={[{ percent }]}
    >
      <PolarAngleAxis type="number" domain={[0, 100]} tick={false} />
      <RadialBar
        dataKey="percent"
        background={{ fill: "var(--muted)" }}
        fill="var(--primary)"
        isAnimationActive={false}
      />
    </RadialBarChart>
  );
}
