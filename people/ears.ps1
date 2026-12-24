# Windows as a listener (and, for comparison, as a speaker). Called by ears.js.
#   -Say   reads every word of the dictionary aloud with the two voices that come with Windows
#   else   hears every wav file in -Dir and picks one word of the dictionary for each
# A dictionary line is: label, then one or more pronunciations, separated by tabs.
param([string]$Dir, [string]$Words, [switch]$Say)
Add-Type -AssemblyName System.Speech
$lines = [string[]](Get-Content -Encoding UTF8 $Words)

if ($Say) {
  $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
  $wav = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo 22050, ([System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen), ([System.Speech.AudioFormat.AudioChannel]::Mono)
  foreach ($v in 'David', 'Zira') {
    New-Item -ItemType Directory -Force "$Dir\$v" | Out-Null
    foreach ($line in $lines) {
      $p = $line.Split("`t")
      $s.SetOutputToWaveFile("$Dir\$v\$($p[0]).wav", $wav)
      $s.SpeakSsml("<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'><voice name='Microsoft $v Desktop'><phoneme alphabet='x-microsoft-sapi' ph='$($p[1])'>$($p[0])</phoneme></voice></speak>")
    }
  }
  $s.SetOutputToNull(); $s.Dispose()
  exit
}

Add-Type -ReferencedAssemblies System.Speech, System.Xml -TypeDefinition @'
using System; using System.IO; using System.Globalization; using System.Speech.Recognition; using System.Speech.Recognition.SrgsGrammar;
public static class Ear {
  public static void Hear(string[] files, string[] lines) {
    using (var r = new SpeechRecognitionEngine(new CultureInfo("en-US"))) {
      var doc = new SrgsDocument(); doc.Culture = new CultureInfo("en-US"); doc.PhoneticAlphabet = SrgsPhoneticAlphabet.Sapi;
      var any = new SrgsOneOf();
      foreach (var line in lines) { var p = line.Split('\t'); for (int i = 1; i < p.Length; i++) { var t = new SrgsToken(p[0]); t.Pronunciation = p[i]; t.Display = p[0]; var it = new SrgsItem(); it.Add(t); any.Add(it); } }
      var rule = new SrgsRule("w", any); doc.Rules.Add(rule); doc.Root = rule;
      r.UpdateRecognizerSetting("AdaptationOn", 0);                         // hear, but do not learn: see the README
      r.UpdateRecognizerSetting("CFGConfidenceRejectionThreshold", 0);      // when unsure, guess
      r.LoadGrammar(new Grammar(doc));
      RecognitionResult unsure = null; string guess = "";
      r.SpeechRecognitionRejected += (s, e) => { unsure = e.Result; };
      r.SpeechHypothesized += (s, e) => { guess = e.Result.Text; };
      foreach (var f in files) {
        unsure = null; guess = ""; r.SetInputToWaveFile(f);
        RecognitionResult x = null; try { x = r.Recognize(TimeSpan.FromSeconds(4)); } catch (Exception) { }
        if (x == null) x = unsure;
        string text = x != null && x.Text != "" ? x.Text : x != null && x.Alternates.Count > 0 && x.Alternates[0].Text != "" ? x.Alternates[0].Text : guess != "" ? guess : "-";
        Console.WriteLine(Path.GetFileNameWithoutExtension(f) + "\t" + text);
      }
    }
  }
}
'@
[Ear]::Hear([string[]](Get-ChildItem $Dir -Filter *.wav | Sort-Object Name | ForEach-Object { $_.FullName }), $lines)
