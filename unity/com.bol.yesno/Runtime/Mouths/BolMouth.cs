using UnityEngine;

namespace Bol.YesNo
{
    /// <summary>
    /// Anything that can move a mouth: 2D sprites, UI images, a 3D blend shape or a
    /// jaw bone. BolSpeaker calls SetMouth every frame while speech plays.
    /// shape: 0 closed, 1 half open, 2 open. openness: 0..1 (smooth, for 3D).
    /// </summary>
    public abstract class BolMouth : MonoBehaviour
    {
        public abstract void SetMouth(int shape, float openness);
    }
}
