#!/usr/bin/env bash
set -euo pipefail

export JENKINS_HOME="$(mktemp -d "${RUNNER_TEMP:-/tmp}/recruitment-jenkins.XXXXXXXX")"
export RECRUITMENT_SCM="$JENKINS_HOME/source.git"
revision=$(git rev-parse --verify HEAD)
git init --bare --initial-branch=jenkins-ci "$RECRUITMENT_SCM"
git push "$RECRUITMENT_SCM" "${revision}:refs/heads/jenkins-ci"
echo "Jenkins source commit: $revision"

controller=http://127.0.0.1:18090
log="$JENKINS_HOME/controller.log"
cookies="$JENKINS_HOME/cookies"
war="$JENKINS_HOME/jenkins.war"
manager="$JENKINS_HOME/plugin-manager.jar"
curl -fsSL --retry 3 'https://get.jenkins.io/war-stable/2.580.3/jenkins.war' -o "$war"
curl -fsSL --retry 3 'https://github.com/jenkinsci/plugin-installation-manager-tool/releases/download/2.17.0/jenkins-plugin-manager-2.17.0.jar' -o "$manager"
java -jar "$manager" --war "$war" --plugin-download-directory "$JENKINS_HOME/plugins" \
  --plugins pipeline-model-definition workflow-job workflow-durable-task-step git timestamper

mkdir -p "$JENKINS_HOME/init.groovy.d"
cat > "$JENKINS_HOME/init.groovy.d/recruitment.groovy" <<'GROOVY'
import hudson.plugins.git.BranchSpec
import hudson.plugins.git.GitSCM
import hudson.plugins.git.UserRemoteConfig
import jenkins.model.Jenkins
import org.jenkinsci.plugins.workflow.cps.CpsScmFlowDefinition
import org.jenkinsci.plugins.workflow.job.WorkflowJob

def source = System.getenv('RECRUITMENT_SCM')
def scm = new GitSCM([new UserRemoteConfig(source, null, null, null)],
                     [new BranchSpec('*/jenkins-ci')], null, null, [])
def job = Jenkins.get().createProject(WorkflowJob, 'recruitment-ci')
job.setDefinition(new CpsScmFlowDefinition(scm, 'Jenkinsfile'))
job.save()
GROOVY

java -Djenkins.install.runSetupWizard=false -Dhudson.plugins.git.GitSCM.ALLOW_LOCAL_CHECKOUT=true \
  -jar "$war" --httpListenAddress=127.0.0.1 --httpPort=18090 >"$log" 2>&1 &
controller_pid=$!
trap 'kill "$controller_pid" 2>/dev/null || true' EXIT

seconds=0
until curl -fsS "$controller/job/recruitment-ci/api/json" -o /dev/null 2>/dev/null; do
  if ! kill -0 "$controller_pid" 2>/dev/null || (( seconds >= 180 )); then
    tail -n 100 "$log"
    exit 1
  fi
  sleep 2
  seconds=$((seconds + 2))
done

crumb=$(curl -fsS -c "$cookies" "$controller/crumbIssuer/api/xml?xpath=concat(//crumbRequestField,%22:%22,//crumb)")
curl -fsS -b "$cookies" -H "$crumb" -X POST "$controller/job/recruitment-ci/build" -o /dev/null
for (( attempt=0; attempt<220; attempt++ )); do
  state=$(curl -fsS "$controller/job/recruitment-ci/1/api/json" 2>/dev/null || true)
  if [[ -n "$state" ]]; then
    result=$(jq -r '.result // empty' <<< "$state")
    if [[ -n "$result" ]]; then
      curl -fsS "$controller/job/recruitment-ci/1/consoleText"
      printf '\nJenkins result: %s\n' "$result"
      [[ "$result" == 'SUCCESS' ]]
      exit
    fi
  fi
  sleep 5
done
curl -fsS "$controller/job/recruitment-ci/1/consoleText" || true
tail -n 80 "$log"
exit 1
