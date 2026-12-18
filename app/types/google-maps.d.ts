// The Google Maps JS API loads from a <script> tag at runtime, so the global
// only exists on window once that script ran. @types/google.maps supplies the
// ambient `google` namespace; this is the one shared declaration of the
// optional window handle, so no component declares its own (two declarations
// of `Window.google` with different shapes refuse to compile).
interface Window {
  google?: typeof google;
}
