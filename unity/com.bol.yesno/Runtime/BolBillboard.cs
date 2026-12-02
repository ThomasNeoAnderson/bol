using UnityEngine;

namespace Bol.YesNo
{
    /// <summary>Keeps a flat (sprite) avatar or panel facing the camera in 3D and VR.</summary>
    public class BolBillboard : MonoBehaviour
    {
        public Camera target;
        [Tooltip("Turn only around the vertical axis, so the avatar stays upright.")]
        public bool uprightOnly = true;

        void LateUpdate()
        {
            var cam = target != null ? target : Camera.main;
            if (cam == null) return;
            Vector3 d = transform.position - cam.transform.position;
            if (uprightOnly) d.y = 0f;
            if (d.sqrMagnitude > 1e-6f) transform.rotation = Quaternion.LookRotation(d, Vector3.up);
        }
    }
}
