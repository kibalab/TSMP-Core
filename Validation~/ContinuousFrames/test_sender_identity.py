import hashlib
import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('sender', Path(__file__).with_name('Compare-Sender.py'))
sender = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sender)

HEADER = b"""%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!114 &11400000
MonoBehaviour:
  m_ObjectHideFlags: 0
  m_CorrespondingSourceObject: {fileID: 0}
  m_PrefabInstance: {fileID: 0}
  m_PrefabAsset: {fileID: 0}
  m_GameObject: {fileID: 0}
  m_Enabled: 1
  m_EditorHideFlags: 0
  m_Script: {fileID: 11500000, guid: bf61d954ecb803046953c666facfb904, type: 3}
  m_Name: """
BODY = b"\n  m_EditorClassIdentifier: \n" + b"""  serializedProgramCompressedBytes: 1f8b
  programUnityEngineObjects: []
  networkCallingEntrypointMetadata: []
"""

class SenderIdentityTests(unittest.TestCase):
    def test_unverified_non_target_blocks_an_otherwise_qualified_comparison(self):
        config={'blocks':24,'observationSeconds':60,'warmupSeconds':10,
                'stagedAssetSha256':{'A':{'TSMPEncoder':'1'*64},'B':{'TSMPEncoder':'2'*64}}}
        passing={'decision':'NO_REGRESSION_OBSERVED','serviceTargetMet':True}
        stable={'controlStable':True,'numericallyStable':True,'plannedSampleMet':True}
        with patch.object(sender,'dataset',return_value={}), patch.object(sender,'controls'), \
             patch.object(sender,'evaluate_workload',return_value=passing), patch.object(sender,'identity',return_value=config), \
             patch.object(sender,'control',return_value=(stable,config)), patch.object(sender.module,'project_versions_verified',return_value=True), \
             patch.object(sender.module,'matched_setup',return_value=True):
            result=sender.assess(Path('comparison'),Path('control'))
        self.assertFalse(result['comparisonIdentityVerified'])
        self.assertEqual(result['decision'],'INCONCLUSIVE_NON_TARGET_PROGRAM_IDENTITY')
        self.assertEqual(sender.module.strict_exit_code(result),2)

    def test_same_files_need_no_optional_archive(self):
        config = {'stagedAssetSha256': {
            'A': {'TSMPCodecRGB16':'a'*64,'Other':'f'*64},
            'B': {'TSMPCodecRGB16':'b'*64,'Other':'F'*64,'Extra':'c'*64}}}
        self.assertEqual(sender.non_target_programs(config,None),{'Other':'same-staged-file','Extra':'missing-side'})

    def test_different_frozen_assets(self):
        with tempfile.TemporaryDirectory() as temp:
            archive=Path(temp)
            for s in 'AB':(archive/s).mkdir()
            a=HEADER+b'1'*32+BODY
            b=HEADER+b'2'*32+BODY
            def check(left,right):
                result={'stagedAssetSha256':{}}
                for side,raw in [('A',left),('B',right)]:
                    (archive/side/'ContinuousFrameProbe.asset').write_bytes(raw)
                    result['stagedAssetSha256'][side]={'ContinuousFrameProbe':hashlib.sha256(raw).hexdigest()}
                return result
            def verdict(c):
                return sender.non_target_programs(c,archive)['ContinuousFrameProbe']
            config=check(a,b)
            self.assertEqual(verdict(config),'verified-display-name-only')
            self.assertEqual(sender.non_target_programs(config,None)['ContinuousFrameProbe'],'unverified-difference')
            (archive/'A'/'ContinuousFrameProbe.asset').write_bytes(b)
            self.assertEqual(verdict(config),'unverified-difference')
            for value in (b.replace(b'1f8b',b'1f8c'),b.replace(b'Objects: []',b'Objects: [{}]'),
                          b.replace(b'Metadata: []',b'Metadata: [{}]'),b+b'  additionalField: 1\n'):
                with self.subTest(value=value[-70:]):
                    self.assertEqual(verdict(check(a,value)),'unverified-difference')
            self.assertEqual(verdict(check(a.replace(b'bf61d',b'00000'),b.replace(b'bf61d',b'00000'))),'unverified-difference')

if __name__=='__main__':
    unittest.main()
