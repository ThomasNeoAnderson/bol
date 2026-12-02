using UnityEngine;

namespace Bol.YesNo
{
    /// <summary>3D mouth: rotates a jaw bone open by up to maxAngle degrees.</summary>
    public class BolJawMouth : BolMouth
    {
        public Transform jaw;
        public Vector3 axis = Vector3.right;
        public float maxAngle = 14f;
        Quaternion closed;
        bool ready;

        public override void SetMouth(int shape, float openness)
        {
            if (jaw == null) return;
            if (!ready) { closed = jaw.localRotation; ready = true; }
            jaw.localRotation = closed * Quaternion.AngleAxis(openness * maxAngle, axis);
        }
    }
}
