using System;
using UnityEngine;
using UnityEngine.UI;

namespace Bol.YesNo
{
    /// <summary>
    /// Shows the question. Prefers the picture of the text made by the caregiver page
    /// (correct Hindi/Tamil/Kannada shaping); falls back to a UI Text, which is fine
    /// for English but may draw Indian scripts wrongly.
    /// </summary>
    public class BolQuestionView : MonoBehaviour
    {
        public RawImage picture;
        public Text text;

        public void Show(BolQuestion q, Texture2D textPicture)
        {
            gameObject.SetActive(true);
            bool usePicture = picture != null && textPicture != null;
            if (picture != null)
            {
                picture.gameObject.SetActive(usePicture);
                if (usePicture) { picture.texture = textPicture; Fit(picture, textPicture); }
            }
            if (text != null)
            {
                text.gameObject.SetActive(!usePicture);
                text.text = q != null ? q.text : "";
            }
        }

        public void ShowMessage(string message)
        {
            gameObject.SetActive(true);
            if (picture != null) picture.gameObject.SetActive(false);
            if (text != null) { text.gameObject.SetActive(true); text.text = message; }
        }

        /// <summary>Keep the picture's proportions inside its box.</summary>
        public static void Fit(RawImage img, Texture tex)
        {
            var arf = img.GetComponent<AspectRatioFitter>();
            if (arf == null) { arf = img.gameObject.AddComponent<AspectRatioFitter>(); arf.aspectMode = AspectRatioFitter.AspectMode.FitInParent; }
            arf.aspectRatio = tex.width / (float)Mathf.Max(1, tex.height);
        }
    }

    /// <summary>
    /// The two big answer buttons. Built from Unity UI, so the same panel works on a
    /// screen-space Canvas (2D, phone, tablet) and a world-space Canvas (3D, VR: add
    /// the XR Interaction Toolkit's TrackedDeviceGraphicRaycaster to the Canvas).
    /// </summary>
    public class BolAnswerPanel : MonoBehaviour
    {
        public Button yesButton, noButton;
        public RawImage yesPicture, noPicture;     // Bol's yes / no symbols
        public RawImage yesWord, noWord;           // the word as a picture (any script)
        public Text yesText, noText;               // fallback when there is no word picture

        public event Action<bool> Answered;

        void Awake()
        {
            if (yesButton != null) yesButton.onClick.AddListener(() => Fire(true));
            if (noButton != null) noButton.onClick.AddListener(() => Fire(false));
        }

        void Fire(bool yes) { if (Answered != null) Answered(yes); }

        public void Show(BolOptions o, Texture2D yesPic, Texture2D noPic, Texture2D yesWordPic, Texture2D noWordPic)
        {
            gameObject.SetActive(true);
            Set(yesPicture, yesPic); Set(noPicture, noPic);
            bool words = yesWordPic != null && noWordPic != null && yesWord != null && noWord != null;
            Set(yesWord, words ? yesWordPic : null); Set(noWord, words ? noWordPic : null);
            if (yesText != null) { yesText.gameObject.SetActive(!words); yesText.text = o != null && o.yes != null ? o.yes.text : "Yes"; }
            if (noText != null) { noText.gameObject.SetActive(!words); noText.text = o != null && o.no != null ? o.no.text : "No"; }
            SetInteractable(true);
        }

        public void SetInteractable(bool on)
        {
            if (yesButton != null) yesButton.interactable = on;
            if (noButton != null) noButton.interactable = on;
        }

        public void Hide() { gameObject.SetActive(false); }

        static void Set(RawImage img, Texture2D tex)
        {
            if (img == null) return;
            img.gameObject.SetActive(tex != null);
            if (tex != null) { img.texture = tex; BolQuestionView.Fit(img, tex); }
        }
    }
}
