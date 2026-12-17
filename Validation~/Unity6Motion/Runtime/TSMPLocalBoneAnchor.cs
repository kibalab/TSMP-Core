using UnityEngine;
using VRC.SDKBase;

namespace K13A.TSMP.Experimental
{
    [AddComponentMenu("TSMP/Experimental/Local Bone Anchor")]
    public sealed class TSMPLocalBoneAnchor : TSMPBehaviour
    {
        public HumanBodyBones bone = HumanBodyBones.RightHand;
        private VRCPlayerApi _owner;

        private void OnEnable()
        {
            Attach();
        }

        public override void OnPlayerJoined(VRCPlayerApi player)
        {
            if (Utilities.IsValid(player) && player.isLocal)
                Attach();
        }

        public void Attach()
        {
            VRCPlayerApi local = Networking.LocalPlayer;
            if (!isActiveAndEnabled || !Utilities.IsValid(local) || (int)bone < 0 || (int)bone >= (int)HumanBodyBones.LastBone)
                return;

            local.AttachTransformToBone(transform, bone);
            _owner = local;
        }

        private void OnDisable()
        {
            if (Utilities.IsValid(_owner))
#if TSMP_VRC_DETACH_TRANSFORM
                _owner.DetachTransform(transform);
#else
                _owner.DetachTransformFromBone(transform);
#endif
            _owner = null;
        }
    }
}
