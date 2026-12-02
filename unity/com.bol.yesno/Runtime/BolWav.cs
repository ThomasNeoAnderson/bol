using System;
using UnityEngine;

namespace Bol.YesNo
{
    /// <summary>Reads the backend's speech (16-bit PCM WAV) into an AudioClip.</summary>
    public static class BolWav
    {
        /// <summary>Samples (-1..1, interleaved), sample rate and channels of a PCM16 WAV.
        /// Throws FormatException for anything else. Does not need Unity.</summary>
        public static float[] Decode(byte[] wav, out int rate, out int channels)
        {
            if (wav == null || wav.Length < 44 || wav[0] != 'R' || wav[1] != 'I' || wav[2] != 'F' || wav[3] != 'F' || wav[8] != 'W' || wav[9] != 'A')
                throw new FormatException("not a WAV file");
            rate = 0; channels = 0; int bits = 0;
            int pos = 12;
            while (pos + 8 <= wav.Length)
            {
                string id = System.Text.Encoding.ASCII.GetString(wav, pos, 4);
                int size = BitConverter.ToInt32(wav, pos + 4);
                int body = pos + 8;
                if (id == "fmt ")
                {
                    int format = BitConverter.ToInt16(wav, body);
                    channels = BitConverter.ToInt16(wav, body + 2);
                    rate = BitConverter.ToInt32(wav, body + 4);
                    bits = BitConverter.ToInt16(wav, body + 14);
                    if (format != 1 || bits != 16) throw new FormatException("only 16-bit PCM WAV is supported");
                }
                else if (id == "data")
                {
                    if (rate == 0) throw new FormatException("WAV has no format chunk");
                    int n = Math.Min(size, wav.Length - body) / 2;
                    var samples = new float[n];
                    for (int i = 0; i < n; i++) samples[i] = BitConverter.ToInt16(wav, body + i * 2) / 32768f;
                    return samples;
                }
                pos = body + size + (size & 1);
            }
            throw new FormatException("WAV has no data");
        }

        public static AudioClip ToClip(byte[] wav, string name)
        {
            try
            {
                int rate, channels;
                float[] s = Decode(wav, out rate, out channels);
                var clip = AudioClip.Create(name, s.Length / Math.Max(1, channels), channels, rate, false);
                clip.SetData(s, 0);
                return clip;
            }
            catch (FormatException e) { Debug.LogWarning("Bol: " + e.Message); return null; }
        }
    }
}
