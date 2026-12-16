import { useAppStoreKey } from '@/store/use-app-store-keys'
import { appStoreActions } from '@/store/actions'
import { useTranslate } from '@/i18n/use-translate'
import { getOrcaCloudTeamCapabilities } from '../../../../../shared/orca-profiles/orca-cloud-team-policy'
import { SettingsSwitchRow } from '../form-controls/SettingsFormControls'
import { getVersionChannel } from '../../../../../shared/updater/release-channel'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import { getReleaseCandidatesSearchEntry } from './updates-search'

export function ReleaseCandidatesSetting({
  appVersion = null,
  forceVisible = false
}: { appVersion?: string | null; forceVisible?: boolean } = {}): React.JSX.Element {
  const t = useTranslate()
  const override = useAppStoreKey('releaseChannelOverride')
  const setReleaseChannelOverride = appStoreActions.setReleaseChannelOverride
  const teamChannel = useAppStoreKey(
    'orcaProfileAuthStatus',
    (status) => getOrcaCloudTeamCapabilities(status)?.teamPolicy?.updateChannel
  )
  const title = t('settings.releaseCandidates.title', 'Release candidates')
  const onRcBuild = appVersion !== null && getVersionChannel(appVersion) === 'rc'
  const description = teamChannel
    ? t('settings.releaseCandidates.teamLocked', 'Set by your team')
    : onRcBuild && override !== 'rc'
      ? t(
          'settings.releaseCandidates.onReleaseCandidate',
          "You're on a release candidate. You'll move to stable when the next stable release ships."
        )
      : t(
          'settings.releaseCandidates.description',
          'Get early builds before they ship to everyone. They may be less stable.'
        )

  return (
    <SearchableSetting
      title={title}
      description={description}
      keywords={getReleaseCandidatesSearchEntry().keywords}
      forceVisible={forceVisible}
    >
      <SettingsSwitchRow
        label={title}
        description={description}
        checked={teamChannel ? teamChannel === 'rc' : override === 'rc'}
        disabled={teamChannel !== undefined}
        onChange={() => setReleaseChannelOverride(override === 'rc' ? null : 'rc')}
      />
    </SearchableSetting>
  )
}
