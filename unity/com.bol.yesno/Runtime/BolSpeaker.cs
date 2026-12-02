using System.Collections;
using UnityEngine;

namespace Bol.YesNo
{
    /// <summary>
    /// Plays speech through an AudioSource and moves the avatar's mouth with its
    /// loudness. Put it on the avatar (for 3D/VR, the AudioSource can be spatial so
    /// the voice comes from the avatar).
    /// </summary>
    [RequireComponent(typeof(AudioSource))]
    public class BolSpeaker : MonoBehaviour
    {
        public BolMouth mouth;
        public BolLipSync lipSync = new BolLipSync();
        AudioSource source;
        readonly float[] block = new float[512];

        public bool IsSpeaking { get { return source != null && source.isPlaying; } }

        void Awake() { source = GetComponent<AudioSource>(); source.playOnAwake = false; }

        /// <summary>Play a clip and wait until it has finished.</summary>
        public IEnumerator Say(AudioClip clip)
        {
            if (clip == null) yield break;
            if (source == null) source = GetComponent<AudioSource>();
            source.Stop();
            source.clip = clip;
            source.Play();
            lipSync.Reset();
            yield return null;
            while (source.isPlaying) yield return null;
            if (mouth != null) mouth.SetMouth(0, 0f);
        }

        public void Stop()
        {
            if (source != null) source.Stop();
            if (mouth != null) mouth.SetMouth(0, 0f);
        }

        void Update()
        {
            if (mouth == null || source == null || !source.isPlaying) return;
            source.GetOutputData(block, 0);
            float level = BolLipSync.Rms(block);
            int shape = lipSync.Update(level, Time.deltaTime);
            mouth.SetMouth(shape, lipSync.Openness(level));
        }
    }
}
