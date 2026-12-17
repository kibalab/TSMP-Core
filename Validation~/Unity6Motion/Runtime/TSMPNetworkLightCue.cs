using K13A.TSMP.Udon;
using UnityEngine;
using VRC.SDK3.Components;

namespace K13A.TSMP.Experimental
{
    [AddComponentMenu("TSMP/Experimental/Network Light Cue")]
    public sealed class TSMPNetworkLightCue : TSMPNetworkBehaviour
    {
        [Min(0f), TransSync("light.intensity")] public float intensity;
        public Light targetLight;

        private VRCTweenHandle _fade;
        private bool _ownsFade;
        private Light _lastLight;
        private float _lastGoal;

        public override void OnTSMPVariableReceived()
        {
            if (!IsTSMPActive() || receiveInterpolation == ReceiveInterpolationMode.None || targetLight == null)
            {
                ResetReceiveState();
                return;
            }
            if (float.IsNaN(intensity) || float.IsInfinity(intensity))
                return;

            float goal = Mathf.Max(0f, intensity);
            float rate = continuousInterpolationRate;
            bool smooth = _lastLight == targetLight && receiveInterpolation == ReceiveInterpolationMode.Continuous &&
                          rate > 0f && !float.IsInfinity(rate);
            if (smooth && _lastGoal == goal && _ownsFade && _fade.IsActive)
                return;

            StopFade();
            _lastLight = targetLight;
            _lastGoal = goal;
            if (!smooth || Mathf.Approximately(targetLight.intensity, goal))
                targetLight.intensity = goal;
            else
            {
                _fade = VRCTween.TweenIntensity(targetLight, goal, 1f / rate, VRCTweenEase.Linear);
                _ownsFade = true;
            }
        }

        public override void ResetReceiveState()
        {
            StopFade();
            _lastLight = null;
        }

        private void OnDisable()
        {
            ResetReceiveState();
        }

        private void StopFade()
        {
            if (_ownsFade && _fade.IsActive)
                _fade.Kill();
            _ownsFade = false;
        }
    }
}
