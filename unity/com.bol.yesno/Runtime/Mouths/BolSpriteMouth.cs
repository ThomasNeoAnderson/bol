using UnityEngine;
using UnityEngine.UI;

namespace Bol.YesNo
{
    /// <summary>2D mouth: swaps between closed / half / open pictures, on a SpriteRenderer
    /// (2D or 3D world, VR) or a UI Image (screen or world-space Canvas).</summary>
    public class BolSpriteMouth : BolMouth
    {
        [Tooltip("Closed, half open, open.")]
        public Sprite[] shapes = new Sprite[3];
        public SpriteRenderer spriteRenderer;
        public Image image;

        public override void SetMouth(int shape, float openness)
        {
            if (shapes == null || shapes.Length == 0) return;
            var s = shapes[Mathf.Clamp(shape, 0, shapes.Length - 1)];
            if (s == null) return;
            if (spriteRenderer != null && spriteRenderer.sprite != s) spriteRenderer.sprite = s;
            if (image != null && image.sprite != s) image.sprite = s;
        }
    }
}
