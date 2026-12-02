#!/bin/sh
# Checks the Unity package WITHOUT Unity (for machines that do not have it):
#  1. type-checks all package code against stand-ins for the Unity API (UnityStubs.cs);
#  2. runs the logic tests (game rules, lip-sync, JSON helpers, WAV reader) with Mono.
# The stand-ins only cover what the package uses and can differ from real Unity, so this
# does not replace opening the package in Unity and running its Test Runner.
# Needs Mono (apt install mono-mcs mono-runtime).
set -e
cd "$(dirname "$0")/../com.bol.yesno"
OUT=$(mktemp -d)
mcs -langversion:7 -nowarn:414,169,649,67 -target:library -out:$OUT/all.dll \
  ../check/UnityStubs.cs ../check/NUnitStub.cs Runtime/*.cs Runtime/Mouths/*.cs Editor/*.cs Tests/Editor/*.cs
echo "type-check: ok"
mcs -langversion:7 -nowarn:414,169,649,67 -out:$OUT/tests.exe ../check/UnityStubs.cs ../check/NUnitStub.cs ../check/Runner.cs \
  Runtime/BolModels.cs Runtime/BolLipSync.cs Runtime/BolGame.cs Runtime/BolWav.cs Tests/Editor/BolLogicTests.cs
mono $OUT/tests.exe
