#if !COMPILER_UDONSHARP
using System;

// Shared measurement rules, independent of Unity scheduling and the runtime under test.
public static class MeasurementMath
{
    public static int CountScheduledSlots(double due, double interval, int available, double begin, double end)
    {
        if (interval <= 0 || available <= 0 || end <= begin) return 0;
        double first = Math.Max(0, Math.Ceiling((begin - due) / interval - 1e-9));
        double lastExclusive = Math.Min(available, Math.Ceiling((end - due) / interval - 1e-9));
        return (int)Math.Max(0, lastExclusive - first);
    }

    public static double LongestWithoutCallback(float[] times, int count, double begin, double end, out int applications)
    {
        applications = 0;
        double previous = begin, longest = 0;
        for (int i = 0; i < count; i++)
        {
            double time = times[i];
            if (time < begin || time >= end) continue;
            if (time < previous) throw new InvalidOperationException("Callback timestamps are out of order.");
            longest = Math.Max(longest, time - previous);
            previous = time;
            applications++;
        }
        return Math.Max(longest, end - previous);
    }
}
#endif
