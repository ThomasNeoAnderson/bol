using UnityEngine;

namespace Bol.YesNo
{
    /// <summary>3D mouth: drives a "mouth open" blend shape (e.g. a VRM/ReadyPlayerMe-style
    /// avatar's jaw or "aa" viseme) from 0 to maxWeight.</summary>
    public class BolBlendShapeMouth : BolMouth
    {
        public SkinnedMeshRenderer face;
        [Tooltip("Name of the blend shape, e.g. jawOpen, mouthOpen, viseme_aa.")]
        public string blendShapeName = "jawOpen";
        public float maxWeight = 100f;
        int index = -2;

        public override void SetMouth(int shape, float openness)
        {
            if (face == null) return;
            if (index == -2) index = face.sharedMesh != null ? face.sharedMesh.GetBlendShapeIndex(blendShapeName) : -1;
            if (index < 0) return;
            face.SetBlendShapeWeight(index, openness * maxWeight);
        }
    }
}
