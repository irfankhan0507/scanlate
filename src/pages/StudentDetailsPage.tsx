import React, { useState, useEffect } from 'react';
import { format, startOfWeek, endOfWeek, isWithinInterval, parseISO, isToday } from 'date-fns';
import { Users, TrendingUp, TrendingDown, CalendarDays } from 'lucide-react';

interface AttendanceRecord {
  id: string;
  date: string;
  time: string;
  registerNumber: string;
  name: string;
  department: string;
  class: string;
  batch: string;
}

export default function StudentDetailsPage() {
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchRecords();
  }, []);

  const fetchRecords = async () => {
    try {
      const res = await fetch('/api/attendance');
      const data = await res.json();
      setRecords(data);
    } catch (err) {
      console.error('Failed to fetch records', err);
    } finally {
      setLoading(false);
    }
  };

  // Calculate Analytics
  const now = new Date();
  // Week starts on Monday (1)
  const weekStart = startOfWeek(now, { weekStartsOn: 1 });
  const weekEnd = endOfWeek(now, { weekStartsOn: 1 });

  const weeklyRecords = records.filter(record => {
    const recordDate = parseISO(record.date);
    return isWithinInterval(recordDate, { start: weekStart, end: weekEnd });
  });

  const dailyRecords = records.filter(record => {
    const recordDate = parseISO(record.date);
    return isToday(recordDate);
  });

  // Calculate department stats for the week
  const deptCounts = weeklyRecords.reduce((acc, record) => {
    const dept = record.department || 'Unknown';
    acc[dept] = (acc[dept] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  let highestDept = { name: 'N/A', count: 0 };
  let lowestDept = { name: 'N/A', count: Infinity };

  Object.entries(deptCounts as Record<string, number>).forEach(([dept, count]) => {
    if (count > highestDept.count) highestDept = { name: dept, count };
    if (count < lowestDept.count) lowestDept = { name: dept, count };
  });

  if (lowestDept.count === Infinity) lowestDept = { name: 'N/A', count: 0 };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold text-slate-800">Weekly Analytics</h1>
        <div className="text-sm text-slate-500 bg-white px-3 py-1.5 rounded-full shadow-sm border border-slate-200">
          {format(weekStart, 'MMM dd')} - {format(weekEnd, 'MMM dd, yyyy')}
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {/* Daily Count */}
          <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200 flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <div className="w-12 h-12 bg-blue-50 rounded-xl flex items-center justify-center text-blue-600">
                <Users className="w-6 h-6" />
              </div>
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Today</span>
            </div>
            <div className="mt-auto">
              <h3 className="text-3xl font-bold text-slate-800">{dailyRecords.length}</h3>
              <p className="text-sm text-slate-500 mt-1 font-medium">Latecomers Today</p>
            </div>
          </div>

          {/* Weekly Count */}
          <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200 flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <div className="w-12 h-12 bg-blue-50 rounded-xl flex items-center justify-center text-blue-600">
                <CalendarDays className="w-6 h-6" />
              </div>
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">This Week</span>
            </div>
            <div className="mt-auto">
              <h3 className="text-3xl font-bold text-slate-800">{weeklyRecords.length}</h3>
              <p className="text-sm text-slate-500 mt-1 font-medium">Latecomers This Week</p>
            </div>
          </div>

          {/* Highest Dept */}
          <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200 flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <div className="w-12 h-12 bg-amber-50 rounded-xl flex items-center justify-center text-amber-600">
                <TrendingUp className="w-6 h-6" />
              </div>
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Highest</span>
            </div>
            <div className="mt-auto">
              <h3 className="text-xl font-bold text-slate-800 truncate" title={highestDept.name}>
                {highestDept.name}
              </h3>
              <p className="text-sm text-slate-500 mt-1 font-medium">
                {highestDept.count} latecomers
              </p>
            </div>
          </div>

          {/* Lowest Dept */}
          <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200 flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <div className="w-12 h-12 bg-emerald-50 rounded-xl flex items-center justify-center text-emerald-600">
                <TrendingDown className="w-6 h-6" />
              </div>
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Lowest</span>
            </div>
            <div className="mt-auto">
              <h3 className="text-xl font-bold text-slate-800 truncate" title={lowestDept.name}>
                {lowestDept.name}
              </h3>
              <p className="text-sm text-slate-500 mt-1 font-medium">
                {lowestDept.count} latecomers
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Weekly Breakdown Chart (Mockup using simple bars) */}
      {!loading && weeklyRecords.length > 0 && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 mt-8">
          <h2 className="text-lg font-semibold text-slate-800 mb-6">Department Breakdown (This Week)</h2>
          <div className="space-y-4">
            {Object.entries(deptCounts as Record<string, number>)
              .sort(([, a], [, b]) => b - a)
              .map(([dept, count]) => {
                const percentage = Math.round((count / weeklyRecords.length) * 100);
                return (
                  <div key={dept}>
                    <div className="flex justify-between text-sm mb-1">
                      <span className="font-medium text-slate-700">{dept}</span>
                      <span className="text-slate-500">{count} ({percentage}%)</span>
                    </div>
                    <div className="w-full bg-slate-100 rounded-full h-2.5">
                      <div 
                        className="bg-blue-500 h-2.5 rounded-full" 
                        style={{ width: `${percentage}%` }}
                      ></div>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}
    </div>
  );
}
