namespace Bol.YesNo
{
    /// <summary>
    /// Turns the loudness of the speech being played into a mouth shape.
    /// 0 = closed, 1 = half open, 2 = open. Same thresholds as the backend's
    /// caregiver page, so the avatar looks the same in both.
    /// </summary>
    public class BolLipSync
    {
        public float halfAt = 0.02f;   // RMS level where the mouth starts to open
        public float openAt = 0.08f;   // RMS level for a fully open mouth
        public float holdSeconds = 0.06f; // keep a shape at least this long (avoids flicker)

        int current;
        float heldFor;

        public int Current { get { return current; } }

        /// <summary>Root-mean-square loudness of a block of samples (-1..1).</summary>
        public static float Rms(float[] samples)
        {
            if (samples == null || samples.Length == 0) return 0f;
            double sum = 0;
            for (int i = 0; i < samples.Length; i++) sum += samples[i] * samples[i];
            return (float)System.Math.Sqrt(sum / samples.Length);
        }

        public int ShapeFor(float level)
        {
            return level < halfAt ? 0 : level < openAt ? 1 : 2;
        }

        /// <summary>Advance by dt seconds with the current loudness; returns the shape to show.</summary>
        public int Update(float level, float dt)
        {
            heldFor += dt;
            int want = ShapeFor(level);
            if (want != current && heldFor >= holdSeconds) { current = want; heldFor = 0f; }
            return current;
        }

        /// <summary>0..1 openness for blend shapes or jaw bones.</summary>
        public float Openness(float level)
        {
            if (level <= halfAt) return 0f;
            float t = (level - halfAt) / (openAt * 1.5f - halfAt);
            return t > 1f ? 1f : t;
        }

        public void Reset() { current = 0; heldFor = 0f; }
    }
}
