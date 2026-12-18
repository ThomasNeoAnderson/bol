// Tiny NUnit stand-in so the package's tests can run outside Unity.
using System;
namespace NUnit.Framework {
  public class TestAttribute : Attribute {}
  public class AssertionException : Exception { public AssertionException(string m) : base(m) {} }
  public static class Assert {
    static void Fail(string m) { throw new AssertionException(m); }
    public static void AreEqual(object e, object a, string m = null) { if (!Equals(e, a) && !(e != null && a != null && Convert.ToDouble(e) == Convert.ToDouble(a) && IsNum(e) && IsNum(a))) Fail((m ?? "") + " expected " + e + " got " + a); }
    static bool IsNum(object o) { return o is int || o is long || o is float || o is double; }
    public static void AreEqual(double e, double a, double tol) { if (Math.Abs(e - a) > tol) Fail("expected " + e + " got " + a); }
    public static void AreNotEqual(object e, object a) { if (Equals(e, a)) Fail("did not expect " + a); }
    public static void IsTrue(bool c, string m = null) { if (!c) Fail(m ?? "expected true"); }
    public static void IsFalse(bool c, string m = null) { if (c) Fail(m ?? "expected false"); }
    public static void That(bool c, string m = null) { if (!c) Fail(m ?? "condition false"); }
    public static void IsNull(object o, string m = null) { if (o != null) Fail((m ?? "") + " expected null"); }
    public static void IsNotNull(object o, string m = null) { if (o == null) Fail((m ?? "") + " expected not null"); }
    public static T Throws<T>(Action a) where T : Exception { try { a(); } catch (T e) { return e; } catch (Exception e) { Fail("wrong exception " + e.GetType()); } Fail("no exception"); return null; }
  }
}
