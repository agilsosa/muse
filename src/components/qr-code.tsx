import { useMemo } from "react";
import { encode } from "uqr";

export function QrCode({
  value,
  label,
  size = 192,
}: {
  value: string;
  label: string;
  size?: number;
}) {
  const qr = useMemo(() => encode(value, { ecc: "M", border: 2 }), [value]);

  const path = useMemo(() => {
    let d = "";
    for (let y = 0; y < qr.size; y++) {
      const row = qr.data[y]!;
      for (let x = 0; x < qr.size; x++) {
        if (row[x]) {
          d += `M${x},${y}h1v1h-1z`;
        }
      }
    }
    return d;
  }, [qr]);

  return (
    <div
      className="inline-flex rounded-lg border border-subtle bg-white p-2"
      style={{ width: size + 16, height: size + 16 }}
    >
      <svg
        role="img"
        aria-label={label}
        viewBox={`0 0 ${qr.size} ${qr.size}`}
        width={size}
        height={size}
        shapeRendering="crispEdges"
      >
        <rect width={qr.size} height={qr.size} fill="white" />
        <path d={path} fill="black" />
      </svg>
    </div>
  );
}
