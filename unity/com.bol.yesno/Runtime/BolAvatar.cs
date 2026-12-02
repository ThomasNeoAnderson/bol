using System.Collections;
using UnityEngine;

namespace Bol.YesNo
{
    /// <summary>
    /// Small signs of life for any avatar: blinking (shows an "eyes closed" object for
    /// a moment) and a reaction to the child's answer (nod for yes, head shake for no),
    /// done by rotating the head (or whole avatar) transform. Works in 2D, 3D and VR.
    /// </summary>
    public class BolAvatar : MonoBehaviour
    {
        [Tooltip("Shown briefly to blink (e.g. the eyes_closed sprite). Optional.")]
        public GameObject eyesClosed;
        [Tooltip("What nods / shakes. Defaults to this transform.")]
        public Transform head;
        public Vector2 blinkEvery = new Vector2(2.5f, 5.5f);
        public float reactDegrees = 7f;
        Quaternion rest;

        void Awake()
        {
            if (head == null) head = transform;
            rest = head.localRotation;
            if (eyesClosed != null) eyesClosed.SetActive(false);
        }

        void OnEnable() { if (eyesClosed != null) StartCoroutine(Blink()); }

        IEnumerator Blink()
        {
            while (true)
            {
                yield return new WaitForSeconds(Random.Range(blinkEvery.x, blinkEvery.y));
                eyesClosed.SetActive(true);
                yield return new WaitForSeconds(0.15f);
                eyesClosed.SetActive(false);
            }
        }

        Coroutine moving;
        Vector3 restPos;

        /// <summary>Nod (yes) or shake the head (no).</summary>
        public void React(bool yes)
        {
            if (moving != null) { StopCoroutine(moving); head.localRotation = rest; head.localPosition = restPos; }
            moving = StartCoroutine(Move(yes));
        }

        IEnumerator Move(bool yes)
        {
            const float duration = 0.9f;
            bool flat = IsFlat();
            restPos = head.localPosition;
            float size = flat ? EstimateHeight() * 0.03f : 0f;
            for (float t = 0; t < duration; t += Time.deltaTime)
            {
                float wave = Mathf.Sin(t / duration * Mathf.PI * 2f) * (1f - t / duration);
                if (yes && flat) head.localPosition = restPos + Vector3.down * Mathf.Abs(wave) * size;          // 2D: bob down
                else head.localRotation = rest * Quaternion.AngleAxis(wave * reactDegrees,
                    yes ? Vector3.right : (flat ? Vector3.forward : Vector3.up));                          // 3D nod / shake, 2D tilt
                yield return null;
            }
            head.localRotation = rest; head.localPosition = restPos; moving = null;
        }

        float EstimateHeight()
        {
            var rt = head as RectTransform;
            if (rt != null) return rt.rect.height;
            var sr = head.GetComponentInChildren<SpriteRenderer>();
            return sr != null ? sr.bounds.size.y / Mathf.Max(0.0001f, head.lossyScale.y) : 1f;
        }

        bool IsFlat() { return GetComponentInChildren<SpriteRenderer>() != null || GetComponentInChildren<UnityEngine.UI.Graphic>() != null; }
    }
}
