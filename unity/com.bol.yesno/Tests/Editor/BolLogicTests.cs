using System;
using System.Collections.Generic;
using NUnit.Framework;

namespace Bol.YesNo.Tests
{
    public class BolGameTests
    {
        static List<BolQuestion> Qs()
        {
            return new List<BolQuestion> {
                new BolQuestion { id = "a", text = "Do you want water?", lang = "en" },
                new BolQuestion { id = "b", text = "क्या तुम्हें पानी चाहिए?", lang = "hi" },
                new BolQuestion { id = "c", text = "", lang = "en" },                 // empty: skipped
                new BolQuestion { id = "d", text = "Are you hungry?", lang = "en" } };
        }

        [Test] public void GoesThroughQuestionsInOrderAndSkipsEmptyOnes()
        {
            var g = new BolGame(Qs());
            Assert.AreEqual(3, g.Count);
            Assert.AreEqual("a", g.Next().id);
            Assert.AreEqual("b", g.Next().id);
            Assert.AreEqual("d", g.Next().id);
            Assert.IsNull(g.Next());
            Assert.IsTrue(g.Finished);
            Assert.IsNull(g.Next(), "stays finished");
        }

        [Test] public void FiltersByLanguage()
        {
            var g = new BolGame(Qs(), "hi");
            Assert.AreEqual(1, g.Count);
            Assert.AreEqual("b", g.Next().id);
        }

        [Test] public void TimesTheAnswerFromTheEndOfTheQuestionAndIgnoresDoubleTaps()
        {
            var g = new BolGame(Qs());
            g.Next();
            g.Asked(10.0);
            g.Repeat(); g.Asked(12.0);                 // a repeat does not restart the clock
            var a = g.Answer(true, 12.5, "Ravi");
            Assert.AreEqual("a", a.questionId);
            Assert.AreEqual("yes", a.answer);
            Assert.AreEqual(2500, a.ms);
            Assert.AreEqual("Ravi", a.child);
            Assert.AreEqual(1, g.Repeats);
            Assert.IsNull(g.Answer(false, 13.0), "second tap ignored");
            g.Next();
            var b = g.Answer(false, 20.0);              // answered while still being spoken
            Assert.AreEqual("no", b.answer);
            Assert.AreEqual(0, b.ms);
        }

        [Test] public void NoQuestionsMeansFinishedAtOnce()
        {
            var g = new BolGame(new List<BolQuestion>());
            Assert.AreEqual(0, g.Count);
            Assert.IsNull(g.Next());
            Assert.IsNull(g.Answer(true, 1));
        }
    }

    public class BolLipSyncTests
    {
        [Test] public void SilenceClosesTheMouthLoudSpeechOpensIt()
        {
            var l = new BolLipSync();
            Assert.AreEqual(0, l.ShapeFor(0.0f));
            Assert.AreEqual(1, l.ShapeFor(0.05f));
            Assert.AreEqual(2, l.ShapeFor(0.2f));
            Assert.AreEqual(0f, l.Openness(0.01f));
            Assert.AreEqual(1f, l.Openness(1f));
            Assert.That(l.Openness(0.06f) > 0f && l.Openness(0.06f) < 1f);
        }

        [Test] public void RmsOfASineIsAboutAmplitudeOverRootTwo()
        {
            var s = new float[1600];
            for (int i = 0; i < s.Length; i++) s[i] = 0.5f * (float)Math.Sin(i * 2 * Math.PI / 32);
            Assert.AreEqual(0.5f / Math.Sqrt(2), BolLipSync.Rms(s), 0.001);
            Assert.AreEqual(0f, BolLipSync.Rms(new float[0]));
        }

        [Test] public void HoldsAShapeBrieflySoTheMouthDoesNotFlicker()
        {
            var l = new BolLipSync { holdSeconds = 0.06f };
            Assert.AreEqual(2, l.Update(0.3f, 0.1f));      // opens
            Assert.AreEqual(2, l.Update(0.0f, 0.02f));     // too soon to close
            Assert.AreEqual(2, l.Update(0.0f, 0.02f));
            Assert.AreEqual(0, l.Update(0.0f, 0.03f));     // held long enough: closes
        }
    }

    public class BolJsonAndWavTests
    {
        [Test] public void WrapsTopLevelArraysForJsonUtility()
        {
            Assert.AreEqual("{\"items\":[{\"id\":\"a\"}]}", BolJson.WrapArray("[{\"id\":\"a\"}] "));
            Assert.AreEqual("{\"items\":[]}", BolJson.WrapArray(""));
        }

        [Test] public void ResolvesServerPaths()
        {
            Assert.AreEqual("http://h:8787/api/x", BolJson.Resolve("http://h:8787/", "/api/x"));
            Assert.AreEqual("http://h:8787/api/x", BolJson.Resolve("http://h:8787", "api/x"));
            Assert.AreEqual("https://o/x", BolJson.Resolve("http://h", "https://o/x"));
            Assert.IsNull(BolJson.Resolve("http://h", ""));
            Assert.IsNull(BolJson.Resolve("http://h", null));
        }

        [Test] public void CacheNamesAreStableAndDiffer()
        {
            Assert.AreEqual(BolJson.CacheName("http://h/a"), BolJson.CacheName("http://h/a"));
            Assert.AreNotEqual(BolJson.CacheName("http://h/a"), BolJson.CacheName("http://h/b"));
            Assert.AreEqual(16, BolJson.CacheName("x").Length);
        }

        [Test] public void SetsOneQueryParameter()
        {
            Assert.AreEqual("/api/q/1/audio?voice=bol", BolJson.WithParam("/api/q/1/audio", "voice", "bol"));
            Assert.AreEqual("/a?speed=0.5&voice=v-asha", BolJson.WithParam("/a?voice=old&speed=0.5", "voice", "v-asha"));
            Assert.AreEqual("/a?voicex=1&voice=a%20b", BolJson.WithParam("/a?voicex=1", "voice", "a b"));
            Assert.IsNull(BolJson.WithParam(null, "voice", "bol"));
        }

        [Test] public void ChoosesTheVoiceAndFallsBackToBols()
        {
            var q = new BolQuestion { id = "1", audio = "/api/questions/1/audio", voice = "v-asha" };
            Assert.AreEqual("v-asha", BolVoice.Wanted(q, ""));
            Assert.AreEqual("bol", BolVoice.Wanted(q, "bol"));                       // session override wins
            Assert.AreEqual("bol", BolVoice.Wanted(new BolQuestion { audio = "/x" }, null));   // older backends send no voice
            Assert.AreEqual("/api/questions/1/audio?voice=v-asha", BolVoice.AudioPath(q, "v-asha"));
            Assert.AreNotEqual(BolJson.CacheName(BolVoice.AudioPath(q, "v-asha")), BolJson.CacheName(BolVoice.AudioPath(q, "bol")));
            Assert.IsTrue(BolVoice.NeedsFallback("v-asha", false));
            Assert.IsFalse(BolVoice.NeedsFallback("v-asha", true));
            Assert.IsFalse(BolVoice.NeedsFallback("bol", false));                     // nothing to fall back to
        }

        static byte[] Wav(short[] samples, int rate)
        {
            var b = new List<byte>();
            Action<string> s = t => b.AddRange(System.Text.Encoding.ASCII.GetBytes(t));
            Action<int> i32 = v => b.AddRange(BitConverter.GetBytes(v));
            Action<short> i16 = v => b.AddRange(BitConverter.GetBytes(v));
            s("RIFF"); i32(36 + samples.Length * 2); s("WAVE");
            s("fmt "); i32(16); i16(1); i16(1); i32(rate); i32(rate * 2); i16(2); i16(16);
            s("data"); i32(samples.Length * 2); foreach (var v in samples) i16(v);
            return b.ToArray();
        }

        [Test] public void DecodesTheBackendsWav()
        {
            int rate, ch;
            var f = BolWav.Decode(Wav(new short[] { 0, 16384, -32768, 32767 }, 16000), out rate, out ch);
            Assert.AreEqual(16000, rate); Assert.AreEqual(1, ch); Assert.AreEqual(4, f.Length);
            Assert.AreEqual(0.5f, f[1], 1e-4); Assert.AreEqual(-1f, f[2], 1e-4);
        }

        [Test] public void RejectsWhatIsNotAWav()
        {
            int rate, ch;
            Assert.Throws<FormatException>(() => BolWav.Decode(new byte[10], out rate, out ch));
            Assert.Throws<FormatException>(() => BolWav.Decode(System.Text.Encoding.ASCII.GetBytes("{\"error\":\"no-voice\",\"message\":\"no voice for hi: run npm run models\"}"), out rate, out ch));
        }
    }
}
