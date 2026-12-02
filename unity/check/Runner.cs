using System; using System.Linq; using System.Reflection;
public static class Runner { public static int Main() {
  int pass = 0, fail = 0;
  foreach (var t in Assembly.GetExecutingAssembly().GetTypes().Where(t => t.Namespace == "Bol.YesNo.Tests"))
    foreach (var m in t.GetMethods().Where(m => m.GetCustomAttributes(typeof(NUnit.Framework.TestAttribute), false).Any())) {
      try { m.Invoke(Activator.CreateInstance(t), null); pass++; Console.WriteLine("  ok   " + t.Name + "." + m.Name); }
      catch (TargetInvocationException e) { fail++; Console.WriteLine("  FAIL " + t.Name + "." + m.Name + ": " + e.InnerException.Message); }
    }
  Console.WriteLine(pass + " passed, " + fail + " failed"); return fail; } }
