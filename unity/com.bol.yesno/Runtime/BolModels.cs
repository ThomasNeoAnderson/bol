using System;
using System.Collections.Generic;

namespace Bol.YesNo
{
    /// <summary>A caregiver's yes/no question, as sent by the Bol backend (GET /api/questions).</summary>
    [Serializable]
    public class BolQuestion
    {
        public string id;
        public string text;
        public string lang;      // en, hi, ta, kn
        public string audio;     // relative URL of the spoken question (WAV)
        public string image;     // relative URL of a picture of the text, or empty
        public string createdAt;
        public string voice;     // voice set on the caregiver page: "bol" (Bol's own) or a cloned caregiver voice id
        public bool voiceReady;  // the speech in that voice is ready on the backend
    }

    /// <summary>One answer choice: Bol's own word, picture, and speech for Yes or No.</summary>
    [Serializable]
    public class BolOption
    {
        public string text;
        public string symbol;    // picture (WebP in Bol; PNG/JPG also accepted)
        public string audio;
        public string textImage; // picture of the word (correct Indian-script shaping)
        public string picture;   // the symbol as PNG (Unity cannot read WebP)
    }

    [Serializable]
    public class BolOptions
    {
        public BolOption yes;
        public BolOption no;
    }

    /// <summary>What the game sends back (POST /api/answers).</summary>
    [Serializable]
    public class BolAnswer
    {
        public string questionId;
        public string answer;    // "yes" or "no"
        public long ms;          // time the child took, from the end of the question
        public string child;
        public string voice;     // the voice the child actually heard ("bol" or a cloned voice id)
    }

    [Serializable]
    public class BolHealth
    {
        public bool ok;
        public string version;
        public string runtime;
        public int questions;
        public bool pinRequired;
    }

    [Serializable]
    public class BolQuestionList { public List<BolQuestion> items = new List<BolQuestion>(); }

    [Serializable]
    internal class BolAnswerQueue { public List<BolAnswer> items = new List<BolAnswer>(); }

    /// <summary>Small helpers that do not need Unity (and are unit-tested outside it).</summary>
    public static class BolJson
    {
        /// <summary>JsonUtility cannot read a top-level JSON array; wrap it as {"items": [...]}.</summary>
        public static string WrapArray(string json)
        {
            return "{\"items\":" + (string.IsNullOrEmpty(json) ? "[]" : json.Trim()) + "}";
        }

        /// <summary>Turn a server path such as "/api/questions/x/audio" into a full URL.</summary>
        public static string Resolve(string baseUrl, string path)
        {
            if (string.IsNullOrEmpty(path)) return null;
            if (path.StartsWith("http://", StringComparison.OrdinalIgnoreCase) || path.StartsWith("https://", StringComparison.OrdinalIgnoreCase)) return path;
            return baseUrl.TrimEnd('/') + "/" + path.TrimStart('/');
        }

        /// <summary>Set (or replace) one query parameter of a URL or path; the value is URL-encoded.</summary>
        public static string WithParam(string url, string key, string value)
        {
            if (string.IsNullOrEmpty(url)) return url;
            string frag = "";
            int h = url.IndexOf('#');
            if (h >= 0) { frag = url.Substring(h); url = url.Substring(0, h); }
            int q = url.IndexOf('?');
            string path = q < 0 ? url : url.Substring(0, q);
            var parts = new List<string>();
            if (q >= 0)
                foreach (var p in url.Substring(q + 1).Split('&'))
                    if (p.Length > 0 && p != key && !p.StartsWith(key + "=", StringComparison.Ordinal)) parts.Add(p);
            parts.Add(key + "=" + Uri.EscapeDataString(value ?? ""));
            return path + "?" + string.Join("&", parts.ToArray()) + frag;
        }

        /// <summary>A file name that is safe on every platform and unique per URL.</summary>
        public static string CacheName(string url)
        {
            unchecked
            {
                ulong h = 14695981039346656037UL;                 // FNV-1a 64
                foreach (char c in url) { h ^= c; h *= 1099511628211UL; }
                return h.ToString("x16");
            }
        }
    }

    /// <summary>Which voice a question is spoken in, and where to fetch it. Does not need Unity.
    /// Every request names its voice, so the device's offline copies are kept apart per voice and
    /// the game always knows which voice the child heard.</summary>
    public static class BolVoice
    {
        public const string Bol = "bol";

        /// <summary>The session's override if set, else the question's own voice, else Bol's.</summary>
        public static string Wanted(BolQuestion q, string voiceOverride)
        {
            if (!string.IsNullOrEmpty(voiceOverride)) return voiceOverride.Trim();
            return q == null || string.IsNullOrEmpty(q.voice) ? Bol : q.voice;
        }

        /// <summary>The question's speech in the given voice.</summary>
        public static string AudioPath(BolQuestion q, string voice)
        {
            return q == null ? null : BolJson.WithParam(q.audio, "voice", string.IsNullOrEmpty(voice) ? Bol : voice);
        }

        /// <summary>A cloned voice that is not ready (or not reachable) falls back to Bol's voice.</summary>
        public static bool NeedsFallback(string voice, bool gotClip)
        {
            return !gotClip && voice != Bol;
        }
    }
}
