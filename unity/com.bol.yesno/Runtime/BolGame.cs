using System;
using System.Collections.Generic;

namespace Bol.YesNo
{
    /// <summary>
    /// The game's rules, without Unity: one question at a time, the child answers
    /// yes or no, the question can be repeated, and the time to answer is measured
    /// from the end of the spoken question. Unit-tested outside Unity.
    /// </summary>
    public class BolGame
    {
        readonly List<BolQuestion> questions;
        int index = -1;
        double askedAt = -1;          // seconds; -1 while the question is still being spoken
        int repeats;
        bool answered;

        public BolGame(IEnumerable<BolQuestion> questions, string onlyLanguage = null)
        {
            this.questions = new List<BolQuestion>();
            foreach (var q in questions)
                if (q != null && !string.IsNullOrEmpty(q.text) && (string.IsNullOrEmpty(onlyLanguage) || q.lang == onlyLanguage))
                    this.questions.Add(q);
        }

        public int Count { get { return questions.Count; } }
        public int Index { get { return index; } }
        public int Repeats { get { return repeats; } }
        public bool Finished { get { return index >= questions.Count; } }
        public bool Answered { get { return answered; } }
        public BolQuestion Current { get { return index >= 0 && index < questions.Count ? questions[index] : null; } }

        /// <summary>Move to the next question; returns it, or null when all are done.</summary>
        public BolQuestion Next()
        {
            if (index < questions.Count) index++;
            askedAt = -1; repeats = 0; answered = false;
            return Current;
        }

        /// <summary>Call when the question has finished being spoken (time in seconds).</summary>
        public void Asked(double now) { if (askedAt < 0) askedAt = now; }

        /// <summary>The child asked to hear it again.</summary>
        public void Repeat() { repeats++; }

        /// <summary>Record the child's answer. Returns what to send to the backend, or null if
        /// there is no current question (e.g. a double tap after the last one).</summary>
        public BolAnswer Answer(bool yes, double now, string child = null)
        {
            var q = Current;
            if (q == null || answered) return null;     // a second tap on the same question is ignored
            answered = true;
            long ms = askedAt < 0 ? 0 : (long)Math.Max(0, Math.Round((now - askedAt) * 1000));
            var a = new BolAnswer { questionId = q.id, answer = yes ? "yes" : "no", ms = ms, child = child };
            askedAt = -1;
            return a;
        }
    }
}
