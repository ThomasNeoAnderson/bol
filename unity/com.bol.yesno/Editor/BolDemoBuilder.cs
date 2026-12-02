using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace Bol.YesNo.Editor
{
    /// <summary>
    /// Menu: Bol > Create 2D Demo Scene / Create 3D (VR-ready) Demo Scene.
    /// Builds a complete, playable scene from code: avatar (copied to Assets/BolDemo/Avatar
    /// so you can replace the pictures with your own), question, Yes/No buttons, and a
    /// BolSession pointing at http://localhost:8787. Press Play with the backend running.
    /// </summary>
    public static class BolDemoBuilder
    {
        const string PackageArt = "Packages/com.bol.yesno/Art/";
        const string DemoDir = "Assets/BolDemo";
        const string AvatarDir = DemoDir + "/Avatar";
        static readonly string[] ArtFiles = { "body", "mouth_closed", "mouth_half", "mouth_open", "eyes_closed" };
        static readonly Color Sky = new Color(0.80f, 0.89f, 0.95f);
        static readonly Color YesGreen = new Color(0.56f, 0.82f, 0.56f);
        static readonly Color NoRed = new Color(0.96f, 0.62f, 0.62f);

        [MenuItem("Bol/Create 2D Demo Scene")]
        public static void Create2D() { Build(false); }

        [MenuItem("Bol/Create 3D (VR-ready) Demo Scene")]
        public static void Create3D() { Build(true); }

        static void Build(bool world)
        {
            if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return;
            var sprites = ImportAvatar();
            var scene = EditorSceneManager.NewScene(NewSceneSetup.DefaultGameObjects, NewSceneMode.Single);
            var cam = Camera.main;
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = Sky;
            MakeEventSystem();

            BolSpeaker speaker; BolAvatar avatar; BolSpriteMouth mouth; Button avatarButton = null;
            Canvas canvas;
            if (!world)
            {
                cam.orthographic = true;
                canvas = MakeCanvas("Bol UI", RenderMode.ScreenSpaceOverlay, cam);
                var root = canvas.transform;
                // Avatar on the left, as UI images (tap it to hear the question again).
                var av = Rect("Avatar", root, new Vector2(0.03f, 0.08f), new Vector2(0.33f, 0.95f));
                avatarButton = av.gameObject.AddComponent<Button>();
                av.gameObject.AddComponent<Image>().color = new Color(1, 1, 1, 0);     // makes the whole avatar tappable
                var body = UIImage("Body", av, sprites[0]);
                var m = UIImage("Mouth", av, sprites[1]);
                var lids = UIImage("Eyes closed", av, sprites[4]);
                mouth = av.gameObject.AddComponent<BolSpriteMouth>();
                mouth.image = m;
                avatar = av.gameObject.AddComponent<BolAvatar>();
                avatar.eyesClosed = lids.gameObject; avatar.head = av;
                av.gameObject.AddComponent<AudioSource>();
                speaker = av.gameObject.AddComponent<BolSpeaker>();
                body.raycastTarget = false; m.raycastTarget = false; lids.raycastTarget = false;
            }
            else
            {
                cam.orthographic = false;
                cam.transform.position = new Vector3(0f, 1.5f, -2.6f);
                cam.transform.rotation = Quaternion.identity;
                // Avatar as sprites standing in the world, turned to face the viewer.
                var av = new GameObject("Avatar");
                av.transform.position = new Vector3(-0.75f, 0.15f, 0f);
                av.transform.localScale = Vector3.one * 0.25f;               // about 1.5 m tall
                var body = WorldSprite("Body", av.transform, sprites[0], 0);
                var mr = WorldSprite("Mouth", av.transform, sprites[1], 1);
                var lids = WorldSprite("Eyes closed", av.transform, sprites[4], 2);
                body.transform.localPosition = Vector3.up * 3.06f;          // pivot at the feet
                mr.transform.localPosition = body.transform.localPosition;
                lids.transform.localPosition = body.transform.localPosition;
                mouth = av.AddComponent<BolSpriteMouth>(); mouth.spriteRenderer = mr;
                avatar = av.AddComponent<BolAvatar>(); avatar.eyesClosed = lids.gameObject;
                var src = av.AddComponent<AudioSource>(); src.spatialBlend = 1f; src.minDistance = 1.5f;   // voice comes from the avatar
                speaker = av.AddComponent<BolSpeaker>();
                av.AddComponent<BolBillboard>();
                canvas = MakeCanvas("Bol UI (world space)", RenderMode.WorldSpace, cam);
                var rt = canvas.GetComponent<RectTransform>();
                rt.sizeDelta = new Vector2(1200, 1000);
                rt.position = new Vector3(0.75f, 1.45f, 0f);
                rt.localScale = Vector3.one * 0.0013f;                      // about 1.6 x 1.3 m
                var bg = canvas.gameObject.AddComponent<Image>(); bg.color = new Color(1, 1, 1, 0.92f);
            }
            mouth.shapes = new[] { sprites[1], sprites[2], sprites[3] };
            speaker.mouth = mouth;

            // Question and answers (right side in 2D; on the floating panel in 3D).
            var area = world ? (RectTransform)canvas.transform : Rect("Questions", canvas.transform, new Vector2(0.36f, 0.05f), new Vector2(0.97f, 0.95f));
            var qv = Rect("Question", area, new Vector2(0.03f, 0.62f), new Vector2(0.97f, 0.97f)).gameObject.AddComponent<BolQuestionView>();
            qv.picture = RawPic("Text picture", qv.transform, new Vector2(0, 0), new Vector2(1, 1));
            qv.text = Label("Text", qv.transform, "…", 64);

            var panel = Rect("Answers", area, new Vector2(0.03f, 0.05f), new Vector2(0.97f, 0.58f)).gameObject.AddComponent<BolAnswerPanel>();
            BuildChoice(panel.transform, true, out panel.yesButton, out panel.yesPicture, out panel.yesWord, out panel.yesText);
            BuildChoice(panel.transform, false, out panel.noButton, out panel.noPicture, out panel.noWord, out panel.noText);

            Button repeat = avatarButton;
            if (world)
            {
                repeat = MakeButton("Hear again", (RectTransform)canvas.transform, new Vector2(0.38f, 0.56f), new Vector2(0.62f, 0.62f), new Color(0.9f, 0.93f, 0.97f));
                Label("Label", repeat.transform, "Hear again", 40);
            }

            var session = new GameObject("Bol Session").AddComponent<BolSession>();
            session.speaker = speaker; session.avatar = avatar; session.questionView = qv;
            session.answerPanel = panel; session.repeatButton = repeat;

            Directory.CreateDirectory(DemoDir);
            string path = DemoDir + (world ? "/BolDemo3D.unity" : "/BolDemo2D.unity");
            EditorSceneManager.SaveScene(scene, path);
            Selection.activeObject = session.gameObject;
            Debug.Log("Bol: created " + path + ". Start the backend (npm start in backend/) and press Play." +
                      (world ? " For VR see the package README (XR Interaction Toolkit)." : ""));
        }

        // ------------------------------------------------------------------ helpers

        /// <summary>Copy the avatar pictures into the project as sprites (pivot at the
        /// centre, same canvas size for every layer so they line up).</summary>
        static Sprite[] ImportAvatar()
        {
            Directory.CreateDirectory(AvatarDir);
            var result = new Sprite[ArtFiles.Length];
            for (int i = 0; i < ArtFiles.Length; i++)
            {
                string dst = AvatarDir + "/" + ArtFiles[i] + ".png";
                if (!File.Exists(dst))
                {
                    // "Packages/..." is a virtual path (git packages live in Library/PackageCache),
                    // so copy through the AssetDatabase rather than the file system.
                    string src = PackageArt + ArtFiles[i] + ".png";
                    if (!AssetDatabase.CopyAsset(src, dst)) throw new FileNotFoundException("Bol: could not copy " + src);
                }
                var imp = (TextureImporter)AssetImporter.GetAtPath(dst);
                if (imp.textureType != TextureImporterType.Sprite || imp.spriteImportMode != SpriteImportMode.Single)
                {
                    imp.textureType = TextureImporterType.Sprite;
                    imp.spriteImportMode = SpriteImportMode.Single;
                    imp.alphaIsTransparency = true;
                    imp.mipmapEnabled = false;
                    imp.SaveAndReimport();
                }
                result[i] = AssetDatabase.LoadAssetAtPath<Sprite>(dst);
            }
            return result;
        }

        static void MakeEventSystem()
        {
            var es = new GameObject("EventSystem", typeof(EventSystem));
            // Projects using the new Input System need its UI module; older ones the standard one.
            var inputSystemModule = Type.GetType("UnityEngine.InputSystem.UI.InputSystemUIInputModule, Unity.InputSystem");
            if (inputSystemModule != null) es.AddComponent(inputSystemModule);
            else es.AddComponent<StandaloneInputModule>();
        }

        static Canvas MakeCanvas(string name, RenderMode mode, Camera cam)
        {
            var go = new GameObject(name, typeof(RectTransform), typeof(Canvas), typeof(GraphicRaycaster));
            var c = go.GetComponent<Canvas>();
            c.renderMode = mode;
            if (mode == RenderMode.WorldSpace) c.worldCamera = cam;
            else
            {
                var s = go.AddComponent<CanvasScaler>();
                s.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
                s.referenceResolution = new Vector2(1920, 1080);
                s.matchWidthOrHeight = 0.5f;
            }
            return c;
        }

        static RectTransform Rect(string name, Transform parent, Vector2 min, Vector2 max)
        {
            var go = new GameObject(name, typeof(RectTransform));
            var rt = go.GetComponent<RectTransform>();
            rt.SetParent(parent, false);
            rt.anchorMin = min; rt.anchorMax = max; rt.offsetMin = Vector2.zero; rt.offsetMax = Vector2.zero;
            return rt;
        }

        static Image UIImage(string name, Transform parent, Sprite s)
        {
            var img = Rect(name, parent, Vector2.zero, Vector2.one).gameObject.AddComponent<Image>();
            img.sprite = s; img.preserveAspect = true;
            return img;
        }

        static RawImage RawPic(string name, Transform parent, Vector2 min, Vector2 max)
        {
            var r = Rect(name, parent, min, max).gameObject.AddComponent<RawImage>();
            r.raycastTarget = false;
            return r;
        }

        static SpriteRenderer WorldSprite(string name, Transform parent, Sprite s, int order)
        {
            var go = new GameObject(name);
            go.transform.SetParent(parent, false);
            var sr = go.AddComponent<SpriteRenderer>();
            sr.sprite = s; sr.sortingOrder = order;
            return sr;
        }

        static Font UIFont()
        {
            Font f = null;
            try { f = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf"); } catch (Exception) { }
            if (f == null) { try { f = Resources.GetBuiltinResource<Font>("Arial.ttf"); } catch (Exception) { } }
            return f;
        }

        static Text Label(string name, Transform parent, string text, int size)
        {
            var t = Rect(name, parent, Vector2.zero, Vector2.one).gameObject.AddComponent<Text>();
            t.font = UIFont(); t.text = text; t.fontSize = size; t.alignment = TextAnchor.MiddleCenter;
            t.color = new Color(0.11f, 0.15f, 0.2f); t.raycastTarget = false;
            t.resizeTextForBestFit = true; t.resizeTextMaxSize = size; t.resizeTextMinSize = 18;
            return t;
        }

        static Button MakeButton(string name, RectTransform parent, Vector2 min, Vector2 max, Color color)
        {
            var rt = Rect(name, parent, min, max);
            var img = rt.gameObject.AddComponent<Image>(); img.color = color;
            var b = rt.gameObject.AddComponent<Button>();
            var cb = b.colors; cb.pressedColor = color * 0.8f; cb.disabledColor = new Color(color.r, color.g, color.b, 0.5f); b.colors = cb;
            return b;
        }

        static void BuildChoice(Transform panel, bool yes, out Button button, out RawImage picture, out RawImage word, out Text text)
        {
            var x0 = yes ? 0.02f : 0.52f;
            button = MakeButton(yes ? "Yes" : "No", (RectTransform)panel, new Vector2(x0, 0.02f), new Vector2(x0 + 0.46f, 0.98f), yes ? YesGreen : NoRed);
            picture = RawPic("Picture", button.transform, new Vector2(0.1f, 0.38f), new Vector2(0.9f, 0.95f));
            word = RawPic("Word", button.transform, new Vector2(0.1f, 0.05f), new Vector2(0.9f, 0.33f));
            text = Label("Word (text)", button.transform, yes ? "Yes" : "No", 60);
            var trt = text.rectTransform; trt.anchorMin = new Vector2(0.05f, 0.03f); trt.anchorMax = new Vector2(0.95f, 0.35f);
        }
    }
}
