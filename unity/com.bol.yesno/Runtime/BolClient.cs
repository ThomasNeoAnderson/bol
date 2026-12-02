using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using UnityEngine;
using UnityEngine.Networking;

namespace Bol.YesNo
{
    /// <summary>
    /// Talks to the Bol local backend over HTTP, and keeps a copy of everything it
    /// downloads (questions, speech, pictures) on the device. When the backend is
    /// not reachable (no Wi-Fi, laptop off, headset elsewhere) the cached copy is
    /// used, so the game keeps working; answers are queued and sent later.
    /// All methods are coroutines: StartCoroutine(client.LoadQuestions(...)).
    /// </summary>
    public class BolClient
    {
        public string BaseUrl { get; private set; }
        public int TimeoutSeconds = 6;
        public bool LastLoadWasOffline { get; private set; }

        readonly string cacheDir;
        readonly string queueFile;

        public BolClient(string baseUrl, string cacheDir = null)
        {
            BaseUrl = string.IsNullOrEmpty(baseUrl) ? "http://localhost:8787" : baseUrl.TrimEnd('/');
            this.cacheDir = cacheDir ?? Path.Combine(Application.persistentDataPath, "BolCache");
            Directory.CreateDirectory(this.cacheDir);
            queueFile = Path.Combine(this.cacheDir, "pending-answers.json");
        }

        string CachePath(string url) { return Path.Combine(cacheDir, BolJson.CacheName(url)); }

        /// <summary>Download bytes; on success keep a copy, on failure use the copy.</summary>
        IEnumerator Fetch(string url, Action<byte[], bool> done)
        {
            using (var req = UnityWebRequest.Get(url))
            {
                req.timeout = TimeoutSeconds;
                yield return req.SendWebRequest();
                if (req.result == UnityWebRequest.Result.Success)
                {
                    byte[] data = req.downloadHandler.data;
                    try { File.WriteAllBytes(CachePath(url), data); } catch (Exception e) { Debug.LogWarning("Bol: could not cache " + url + ": " + e.Message); }
                    done(data, false);
                    yield break;
                }
                string cached = CachePath(url);
                if (File.Exists(cached)) { done(File.ReadAllBytes(cached), true); yield break; }
                Debug.LogWarning("Bol: " + url + " failed (" + req.error + ") and is not cached.");
                done(null, true);
            }
        }

        public IEnumerator Health(Action<BolHealth> done)
        {
            using (var req = UnityWebRequest.Get(BaseUrl + "/api/health"))
            {
                req.timeout = TimeoutSeconds;
                yield return req.SendWebRequest();
                done(req.result == UnityWebRequest.Result.Success ? JsonUtility.FromJson<BolHealth>(req.downloadHandler.text) : null);
            }
        }

        /// <summary>The caregiver's questions in game order (optionally one language).</summary>
        public IEnumerator LoadQuestions(string lang, Action<List<BolQuestion>> done)
        {
            string url = BaseUrl + "/api/questions" + (string.IsNullOrEmpty(lang) ? "" : "?lang=" + lang);
            byte[] data = null; bool offline = false;
            yield return Fetch(url, (d, o) => { data = d; offline = o; });
            LastLoadWasOffline = offline;
            if (data == null) { done(new List<BolQuestion>()); yield break; }
            var list = JsonUtility.FromJson<BolQuestionList>(BolJson.WrapArray(System.Text.Encoding.UTF8.GetString(data)));
            done(list.items ?? new List<BolQuestion>());
        }

        public IEnumerator LoadOptions(string lang, Action<BolOptions> done)
        {
            byte[] data = null;
            yield return Fetch(BaseUrl + "/api/options?lang=" + lang, (d, o) => data = d);
            done(data == null ? null : JsonUtility.FromJson<BolOptions>(System.Text.Encoding.UTF8.GetString(data)));
        }

        /// <summary>Speech (WAV) as an AudioClip; speed 0.5 (slow) .. 2.</summary>
        public IEnumerator LoadClip(string path, float speed, Action<AudioClip> done)
        {
            string url = BolJson.Resolve(BaseUrl, path);
            if (url == null) { done(null); yield break; }
            if (Math.Abs(speed - 1f) > 0.01f) url += (url.Contains("?") ? "&" : "?") + "speed=" + speed.ToString("0.##", System.Globalization.CultureInfo.InvariantCulture);
            byte[] data = null;
            yield return Fetch(url, (d, o) => data = d);
            if (data == null) { done(null); yield break; }
            done(BolWav.ToClip(data, "bol-speech"));
        }

        /// <summary>A picture (PNG/JPG) as a texture, or null. Bol's symbols are WebP, which Unity
        /// cannot decode, so for those the backend's PNG word picture is used instead.</summary>
        public IEnumerator LoadTexture(string path, Action<Texture2D> done)
        {
            string url = BolJson.Resolve(BaseUrl, path);
            if (url == null || url.EndsWith(".webp", StringComparison.OrdinalIgnoreCase)) { done(null); yield break; }
            byte[] data = null;
            yield return Fetch(url, (d, o) => data = d);
            if (data == null) { done(null); yield break; }
            var tex = new Texture2D(2, 2, TextureFormat.RGBA32, false);
            done(tex.LoadImage(data) ? tex : null);
        }

        /// <summary>Send an answer; if the backend cannot be reached it is kept and sent next time.</summary>
        public IEnumerator SendAnswer(BolAnswer answer, Action<bool> done = null)
        {
            var queue = LoadQueue();
            queue.items.Add(answer);
            var still = new BolAnswerQueue();
            foreach (var a in queue.items)
            {
                bool ok = false;
                using (var req = new UnityWebRequest(BaseUrl + "/api/answers", "POST"))
                {
                    req.uploadHandler = new UploadHandlerRaw(System.Text.Encoding.UTF8.GetBytes(JsonUtility.ToJson(a)));
                    req.downloadHandler = new DownloadHandlerBuffer();
                    req.SetRequestHeader("Content-Type", "application/json");
                    req.timeout = TimeoutSeconds;
                    yield return req.SendWebRequest();
                    // 404 = the question was deleted meanwhile; nothing to retry.
                    ok = req.result == UnityWebRequest.Result.Success || req.responseCode == 404;
                }
                if (!ok) still.items.Add(a);
            }
            SaveQueue(still);
            if (done != null) done(still.items.Count == 0);
        }

        public int PendingAnswers { get { return LoadQueue().items.Count; } }

        BolAnswerQueue LoadQueue()
        {
            try { if (File.Exists(queueFile)) return JsonUtility.FromJson<BolAnswerQueue>(File.ReadAllText(queueFile)) ?? new BolAnswerQueue(); }
            catch (Exception) { }
            return new BolAnswerQueue();
        }

        void SaveQueue(BolAnswerQueue q)
        {
            try { File.WriteAllText(queueFile, JsonUtility.ToJson(q)); }
            catch (Exception e) { Debug.LogWarning("Bol: could not save pending answers: " + e.Message); }
        }
    }
}
