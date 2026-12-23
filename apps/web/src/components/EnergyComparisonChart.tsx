'use client';

import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DailyEnergyPoint } from '@/lib/types';

export default function EnergyComparisonChart({
  data,
}: {
  data: DailyEnergyPoint[];
}) {
  return (
    <div className="h-72 w-full min-w-0 sm:h-80">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={data}
          margin={{ top: 10, right: 16, left: 0, bottom: 8 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#dce5dc" />
          <XAxis
            dataKey="date"
            tick={{ fontSize: 11, fill: '#4b5e54' }}
            minTickGap={20}
          />
          <YAxis
            width="auto"
            tick={{ fontSize: 11, fill: '#4b5e54' }}
            unit=" kWh"
          />
          <Tooltip
            formatter={(value) => [`${Number(value).toFixed(2)} kWh`, '']}
            contentStyle={{
              backgroundColor: '#ffffff',
              borderColor: '#dce5dc',
              borderRadius: '0.75rem',
              fontSize: '12px',
            }}
          />
          <Legend wrapperStyle={{ fontSize: '12px' }} />
          <Line
            type="monotone"
            dataKey="productionKwh"
            name="Estimasi Produksi (kWh)"
            stroke="#166534"
            strokeWidth={2}
            dot={false}
          />
          <Line
            type="monotone"
            dataKey="consumptionKwh"
            name="Konsumsi (kWh)"
            stroke="#b45309"
            strokeWidth={2}
            dot={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
