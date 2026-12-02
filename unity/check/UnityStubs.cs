// Minimal stand-ins for the Unity API, ONLY to type-check the package outside Unity.
using System; using System.Collections;
namespace UnityEngine {
  public class Object { public string name; public static void Destroy(Object o) {} }
  public class Component : Object { public GameObject gameObject; public Transform transform;
    public T GetComponent<T>() { return default(T); } public T GetComponentInChildren<T>() { return default(T); } }
  public class Behaviour : Component { public bool enabled; }
  public class Coroutine {}
  public class MonoBehaviour : Behaviour { public Coroutine StartCoroutine(IEnumerator e) { return null; } public void StopCoroutine(Coroutine c) {} }
  public class GameObject : Object { public GameObject(string n, params Type[] t) {} public GameObject(string n) {} public GameObject() {}
    public Transform transform; public void SetActive(bool b) {} public T AddComponent<T>() where T : Component { return default(T); }
    public Component AddComponent(Type t) { return null; } public T GetComponent<T>() { return default(T); } }
  public class Transform : Component { public Vector3 position, localPosition, localScale, lossyScale; public Quaternion rotation, localRotation;
    public void SetParent(Transform p, bool w) {} }
  public struct Rect { public float width, height; }
  public class RectTransform : Transform { public Rect rect; public Vector2 anchorMin, anchorMax, offsetMin, offsetMax, sizeDelta; }
  public struct Vector2 { public float x, y; public Vector2(float a, float b) { x = a; y = b; } public static Vector2 zero, one; }
  public struct Vector3 { public float x, y, z; public Vector3(float a, float b, float c) { x = a; y = b; z = c; }
    public static Vector3 zero, one, up, down, right, forward; public float sqrMagnitude { get { return 0; } }
    public static Vector3 operator +(Vector3 a, Vector3 b) { return a; } public static Vector3 operator -(Vector3 a, Vector3 b) { return a; }
    public static Vector3 operator *(Vector3 a, float b) { return a; } public static Vector3 operator *(float b, Vector3 a) { return a; } }
  public struct Quaternion { public static Quaternion identity; public static Quaternion AngleAxis(float a, Vector3 v) { return identity; }
    public static Quaternion LookRotation(Vector3 f, Vector3 u) { return identity; } public static Quaternion operator *(Quaternion a, Quaternion b) { return a; } }
  public struct Color { public float r, g, b, a; public Color(float r, float g, float b) { this.r = r; this.g = g; this.b = b; a = 1; }
    public Color(float r, float g, float b, float a) { this.r = r; this.g = g; this.b = b; this.a = a; } public static Color operator *(Color c, float f) { return c; } }
  public static class Mathf { public const float PI = 3.14159f; public static float Sin(float f) { return 0; } public static float Abs(float f) { return f; }
    public static float Max(float a, float b) { return a; } public static int Clamp(int v, int a, int b) { return v; } public static float Clamp01(float v) { return v; } }
  public static class Random { public static float Range(float a, float b) { return a; } }
  public class YieldInstruction {} public class WaitForSeconds : YieldInstruction { public WaitForSeconds(float s) {} }
  public class AsyncOperation : YieldInstruction {}
  public static class Time { public static float deltaTime, realtimeSinceStartup; }
  public static class Debug { public static void Log(object o) {} public static void LogWarning(object o) {} }
  public static class Application { public static string persistentDataPath; }
  public class AudioClip : Object { public int frequency; public float length; public static AudioClip Create(string n, int len, int ch, int f, bool s) { return null; } public bool SetData(float[] d, int o) { return true; } }
  public class AudioSource : Behaviour { public bool playOnAwake, isPlaying; public AudioClip clip; public float spatialBlend, minDistance;
    public void Play() {} public void Stop() {} public void GetOutputData(float[] d, int ch) {} }
  public class Texture : Object { public int width, height; }
  public enum TextureFormat { RGBA32 }
  public class Texture2D : Texture { public Texture2D(int w, int h, TextureFormat f, bool m) {} }
  public static class ImageConversion { public static bool LoadImage(this Texture2D t, byte[] d) { return true; } }
  public class Sprite : Object {}
  public struct Bounds { public Vector3 size; }
  public class Renderer : Component { public Bounds bounds; public int sortingOrder; }
  public class SpriteRenderer : Renderer { public Sprite sprite; }
  public class Mesh : Object { public int GetBlendShapeIndex(string n) { return 0; } }
  public class SkinnedMeshRenderer : Renderer { public Mesh sharedMesh; public void SetBlendShapeWeight(int i, float w) {} }
  public enum CameraClearFlags { SolidColor }
  public class Camera : Behaviour { public static Camera main; public bool orthographic; public CameraClearFlags clearFlags; public Color backgroundColor; }
  public class Font : Object {}
  public static class Resources { public static T GetBuiltinResource<T>(string p) where T : Object { return null; } }
  public enum TextAnchor { MiddleCenter } public enum RenderMode { ScreenSpaceOverlay, WorldSpace }
  public class Canvas : Behaviour { public RenderMode renderMode; public Camera worldCamera; }
  [AttributeUsage(AttributeTargets.Class)] public class RequireComponent : Attribute { public RequireComponent(Type t) {} }
  public class TooltipAttribute : Attribute { public TooltipAttribute(string s) {} }
  public class HeaderAttribute : Attribute { public HeaderAttribute(string s) {} }
  public class RangeAttribute : Attribute { public RangeAttribute(float a, float b) {} }
  public static class JsonUtility { public static T FromJson<T>(string s) { return default(T); } public static string ToJson(object o) { return ""; } }
}
namespace UnityEngine.Events { public class UnityEvent { public void Invoke() {} public void AddListener(Action a) {} } }
namespace UnityEngine.SceneManagement { public struct Scene {} }
namespace UnityEngine.EventSystems { public class EventSystem : UnityEngine.MonoBehaviour {} public class StandaloneInputModule : UnityEngine.MonoBehaviour {} }
namespace UnityEngine.UI {
  using UnityEngine; using UnityEngine.Events;
  public class Graphic : MonoBehaviour { public Color color; public bool raycastTarget; public RectTransform rectTransform; }
  public class Image : Graphic { public Sprite sprite; public bool preserveAspect; }
  public class RawImage : Graphic { public Texture texture; }
  public class Text : Graphic { public Font font; public string text; public int fontSize, resizeTextMaxSize, resizeTextMinSize; public TextAnchor alignment; public bool resizeTextForBestFit; }
  public struct ColorBlock { public Color pressedColor, disabledColor; }
  public class Button : MonoBehaviour { public class ButtonClickedEvent : UnityEvent {} public ButtonClickedEvent onClick; public bool interactable; public ColorBlock colors; }
  public class AspectRatioFitter : MonoBehaviour { public enum AspectMode { FitInParent } public AspectMode aspectMode; public float aspectRatio; }
  public class CanvasScaler : MonoBehaviour { public enum ScaleMode { ScaleWithScreenSize } public ScaleMode uiScaleMode; public Vector2 referenceResolution; public float matchWidthOrHeight; }
  public class GraphicRaycaster : MonoBehaviour {}
}
namespace UnityEngine.Networking {
  public class DownloadHandler { public byte[] data; public string text; }
  public class DownloadHandlerBuffer : DownloadHandler {}
  public class UploadHandler {} public class UploadHandlerRaw : UploadHandler { public UploadHandlerRaw(byte[] d) {} }
  public class UnityWebRequestAsyncOperation : UnityEngine.AsyncOperation {}
  public class UnityWebRequest : IDisposable { public enum Result { InProgress, Success, ConnectionError, ProtocolError, DataProcessingError }
    public UnityWebRequest(string u, string m) {} public static UnityWebRequest Get(string u) { return null; }
    public int timeout; public Result result; public DownloadHandler downloadHandler; public UploadHandler uploadHandler; public string error; public long responseCode;
    public UnityWebRequestAsyncOperation SendWebRequest() { return null; } public void SetRequestHeader(string a, string b) {} public void Dispose() {} }
}
namespace UnityEditor {
  using UnityEngine;
  public class MenuItem : Attribute { public MenuItem(string s) {} }
  public static class AssetDatabase { public static void ImportAsset(string p) {} public static bool CopyAsset(string a, string b) { return true; } public static T LoadAssetAtPath<T>(string p) where T : Object { return null; } }
  public class AssetImporter : Object { public static AssetImporter GetAtPath(string p) { return null; } public void SaveAndReimport() {} }
  public enum TextureImporterType { Default, Sprite } public enum SpriteImportMode { None, Single }
  public class TextureImporter : AssetImporter { public TextureImporterType textureType; public SpriteImportMode spriteImportMode; public bool alphaIsTransparency, mipmapEnabled; }
  public static class Selection { public static Object activeObject; }
}
namespace UnityEditor.SceneManagement {
  using UnityEngine.SceneManagement;
  public enum NewSceneSetup { DefaultGameObjects } public enum NewSceneMode { Single }
  public static class EditorSceneManager { public static bool SaveCurrentModifiedScenesIfUserWantsTo() { return true; }
    public static Scene NewScene(NewSceneSetup s, NewSceneMode m) { return default(Scene); } public static bool SaveScene(Scene s, string p) { return true; } }
}
