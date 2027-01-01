#if MEASUREMENT_MATH_TESTS
using System;
public static class MeasurementMathTests
{
    static void Equal(double actual, double expected, string message)
    {
        if (Math.Abs(actual - expected) > .00001) throw new Exception(message + ": " + actual + " != " + expected);
    }
    public static void Main()
    {
        Equal(MeasurementMath.CountScheduledSlots(13.9, 1.0 / 30, 7, 2, 14), 3, "Stall across end retains window deadlines");
        Equal(MeasurementMath.CountScheduledSlots(14, 1.0 / 30, 100, 2, 14), 0, "End excluded");
        Equal(MeasurementMath.CountScheduledSlots(2, 1.0 / 30, 1000, 2, 14), 360, "Both window edges");
        Equal(MeasurementMath.CountScheduledSlots(1.9, 1.0 / 30, 4, 2, 14), 1, "Warmup deadlines excluded");
        Equal(MeasurementMath.CountScheduledSlots(13.9, 1.0 / 30, int.MaxValue, 2, 14), 3, "No final step still closes window");
        int n;
        Equal(MeasurementMath.LongestWithoutCallback(new float[0], 0, 2, 14, out n), 12, "No callback"); Equal(n, 0, "Empty count");
        Equal(MeasurementMath.LongestWithoutCallback(new[] { 1f, 3f, 5f, 13f, 14f, 15f }, 6, 2, 14, out n), 8, "Leading, interior, trailing gaps"); Equal(n, 3, "Window callback count");
        Equal(MeasurementMath.LongestWithoutCallback(new[] { 2f, 14f }, 2, 2, 14, out n), 12, "Begin included, end excluded"); Equal(n, 1, "Boundary count");
        Console.WriteLine("PASS measurement-window scheduling and callback-gap boundaries (pure CLR logic tests; no performance claim).");
    }
}
#endif
