using NUnit.Framework;
using UnityEngine;

namespace Bol.YesNo.Tests
{
    /// <summary>Checks that need Unity itself (JsonUtility, AudioClip).</summary>
    public class BolUnityTests
    {
        [Test] public void ReadsTheBackendsQuestionList()
        {
            const string json = "[{\"id\":\"a1\",\"text\":\"Do you want water?\",\"lang\":\"en\",\"createdAt\":\"2026-12-03T10:00:00Z\",\"audio\":\"/api/questions/a1/audio\",\"image\":null}]";
            var list = JsonUtility.FromJson<BolQuestionList>(BolJson.WrapArray(json));
            Assert.AreEqual(1, list.items.Count);
            Assert.AreEqual("Do you want water?", list.items[0].text);
            Assert.AreEqual("/api/questions/a1/audio", list.items[0].audio);
        }

        [Test] public void ReadsYesNoOptions()
        {
            const string json = "{\"yes\":{\"text\":\"ஆமா\",\"symbol\":\"/symbols/core-4.webp\",\"audio\":\"/api/options/yes/audio?lang=ta\",\"textImage\":\"/labels/ta-yes.png\",\"picture\":\"/labels/symbol-yes.png\"},\"no\":{\"text\":\"இல்ல\",\"symbol\":\"/symbols/core-5.webp\",\"audio\":\"/api/options/no/audio?lang=ta\",\"textImage\":\"/labels/ta-no.png\",\"picture\":\"/labels/symbol-no.png\"}}";
            var o = JsonUtility.FromJson<BolOptions>(json);
            Assert.AreEqual("ஆமா", o.yes.text);
            Assert.AreEqual("/labels/symbol-no.png", o.no.picture);
        }

        [Test] public void MakesAnAudioClipFromWav()
        {
            var bytes = new byte[44 + 3200];
            System.Text.Encoding.ASCII.GetBytes("RIFF").CopyTo(bytes, 0);
            System.Text.Encoding.ASCII.GetBytes("WAVEfmt ").CopyTo(bytes, 8);
            System.BitConverter.GetBytes(16).CopyTo(bytes, 16); System.BitConverter.GetBytes((short)1).CopyTo(bytes, 20);
            System.BitConverter.GetBytes((short)1).CopyTo(bytes, 22); System.BitConverter.GetBytes(16000).CopyTo(bytes, 24);
            System.BitConverter.GetBytes(32000).CopyTo(bytes, 28); System.BitConverter.GetBytes((short)2).CopyTo(bytes, 32);
            System.BitConverter.GetBytes((short)16).CopyTo(bytes, 34);
            System.Text.Encoding.ASCII.GetBytes("data").CopyTo(bytes, 36); System.BitConverter.GetBytes(3200).CopyTo(bytes, 40);
            var clip = BolWav.ToClip(bytes, "t");
            Assert.IsNotNull(clip);
            Assert.AreEqual(16000, clip.frequency);
            Assert.AreEqual(0.1f, clip.length, 0.001f);
        }
    }
}
