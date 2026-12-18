using System.Collections;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Events;
using UnityEngine.UI;

namespace Bol.YesNo
{
    /// <summary>
    /// Runs the game: the avatar speaks each caregiver question, the child taps Yes or
    /// No, the avatar nods or shakes its head and says the word, and the answer goes
    /// back to the caregiver. Wire it to any avatar, question view and answer panel;
    /// the menu Bol > Create … Demo Scene builds a ready-made 2D or 3D/VR scene.
    /// </summary>
    public class BolSession : MonoBehaviour
    {
        [Header("Backend")]
        [Tooltip("Address of the Bol backend. On a phone or headset use the laptop's Wi-Fi address it prints with --lan, e.g. http://192.168.1.20:8787")]
        public string serverUrl = "http://localhost:8787";
        [Tooltip("Only questions in this language (en, hi, ta, kn). Empty = all.")]
        public string language = "";
        [Range(0.5f, 2f)] public float speechSpeed = 1f;
        [Tooltip("Speak every question in this voice instead of the one set on the caregiver page: a caregiver voice id from Mimvox, or \"bol\" for Bol's own voice. Empty = each question's own voice. Useful for comparing voices.")]
        public string voiceOverride = "";
        [Tooltip("Optional name stored with each answer, for the caregiver.")]
        public string childName = "";

        [Header("Scene")]
        public BolSpeaker speaker;
        public BolAvatar avatar;
        public BolQuestionView questionView;
        public BolAnswerPanel answerPanel;
        [Tooltip("Optional: plays the question again.")]
        public Button repeatButton;

        [Header("Behaviour")]
        public bool startOnPlay = true;
        public bool sayAnswerWord = true;
        public float pauseBetweenQuestions = 1f;
        public string finishedMessage = "Well done!";
        public UnityEvent onFinished = new UnityEvent();

        public BolClient Client { get; private set; }
        public BolGame Game { get; private set; }
        public bool Running { get; private set; }

        class LangPack { public BolOptions options; public Texture2D yesPic, noPic, yesWord, noWord; public AudioClip yesClip, noClip; }
        readonly Dictionary<string, LangPack> packs = new Dictionary<string, LangPack>();
        bool? chosen;
        AudioClip questionClip;

        void Start()
        {
            if (answerPanel != null) { answerPanel.Answered += OnAnswered; answerPanel.Hide(); }
            if (repeatButton != null) repeatButton.onClick.AddListener(Repeat);
            if (startOnPlay) Begin();
        }

        public void Begin()
        {
            if (Running) return;
            StartCoroutine(Run());
        }

        public void Repeat()
        {
            if (Game == null || Game.Current == null || questionClip == null || speaker == null || speaker.IsSpeaking) return;
            Game.Repeat();
            StartCoroutine(speaker.Say(questionClip));
        }

        void OnAnswered(bool yes) { if (Running && chosen == null && Game != null && Game.Current != null) chosen = yes; }

        IEnumerator Run()
        {
            Running = true;
            Client = new BolClient(serverUrl);
            if (questionView != null) questionView.ShowMessage("…");

            List<BolQuestion> list = null;
            yield return Client.LoadQuestions(language, l => list = l);
            Game = new BolGame(list, string.IsNullOrEmpty(language) ? null : language);
            if (Game.Count == 0)
            {
                if (questionView != null) questionView.ShowMessage(Client.LastLoadWasOffline
                    ? "Cannot reach the Bol backend at " + serverUrl + " and no questions are saved on this device yet."
                    : "No questions yet. Add some on the caregiver page.");
                Running = false;
                yield break;
            }
            if (Client.LastLoadWasOffline) Debug.Log("Bol: backend not reachable; playing the questions saved on this device.");

            while (Game.Next() != null)
            {
                var q = Game.Current;
                LangPack pack = null;
                yield return LoadPack(q.lang, p => pack = p);
                Texture2D textPic = null;
                yield return Client.LoadTexture(q.image, t => textPic = t);
                questionClip = null;
                string heard = BolVoice.Wanted(q, voiceOverride);
                yield return Client.LoadClip(BolVoice.AudioPath(q, heard), speechSpeed, c => questionClip = c);
                if (BolVoice.NeedsFallback(heard, questionClip != null))
                {
                    // The caregiver's voice is not ready (or Mimvox is off): use Bol's voice, and record that.
                    heard = BolVoice.Bol;
                    yield return Client.LoadClip(BolVoice.AudioPath(q, heard), speechSpeed, c => questionClip = c);
                }

                if (questionView != null) questionView.Show(q, textPic);
                if (answerPanel != null) answerPanel.Show(pack.options, pack.yesPic, pack.noPic, pack.yesWord, pack.noWord);
                chosen = null;
                if (speaker != null) yield return speaker.Say(questionClip);
                Game.Asked(Time.realtimeSinceStartup);

                while (chosen == null) yield return null;           // wait for the child (the question can be repeated)
                bool yes = chosen.Value;
                var answer = Game.Answer(yes, Time.realtimeSinceStartup, string.IsNullOrEmpty(childName) ? null : childName);
                if (answer != null) answer.voice = questionClip != null ? heard : null;
                if (answerPanel != null) answerPanel.SetInteractable(false);
                if (avatar != null) avatar.React(yes);
                if (answer != null) StartCoroutine(Client.SendAnswer(answer));
                if (sayAnswerWord && speaker != null) yield return speaker.Say(yes ? pack.yesClip : pack.noClip);
                yield return new WaitForSeconds(pauseBetweenQuestions);
            }

            if (answerPanel != null) answerPanel.Hide();
            if (questionView != null) questionView.ShowMessage(finishedMessage);
            Running = false;
            onFinished.Invoke();
        }

        /// <summary>Yes/No words, pictures and speech for one language (loaded once).</summary>
        IEnumerator LoadPack(string lang, System.Action<LangPack> done)
        {
            LangPack p;
            if (packs.TryGetValue(lang, out p)) { done(p); yield break; }
            p = new LangPack();
            yield return Client.LoadOptions(lang, o => p.options = o);
            if (p.options != null)
            {
                yield return Client.LoadTexture(p.options.yes.picture, t => p.yesPic = t);
                yield return Client.LoadTexture(p.options.no.picture, t => p.noPic = t);
                yield return Client.LoadTexture(p.options.yes.textImage, t => p.yesWord = t);
                yield return Client.LoadTexture(p.options.no.textImage, t => p.noWord = t);
                yield return Client.LoadClip(p.options.yes.audio, speechSpeed, c => p.yesClip = c);
                yield return Client.LoadClip(p.options.no.audio, speechSpeed, c => p.noClip = c);
            }
            packs[lang] = p;
            done(p);
        }
    }
}
