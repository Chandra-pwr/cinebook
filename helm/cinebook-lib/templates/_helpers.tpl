{{- define "cinebook-lib.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "cinebook-lib.fullname" -}}
{{- if .Values.fullnameOverride -}}
{{- .Values.fullnameOverride | trunc 63 | trimSuffix "-" -}}
{{- else -}}
{{- $name := default .Chart.Name .Values.nameOverride -}}
{{- if contains $name .Release.Name -}}
{{- .Release.Name | trunc 63 | trimSuffix "-" -}}
{{- else -}}
{{- printf "%s-%s" .Release.Name $name | trunc 63 | trimSuffix "-" -}}
{{- end -}}
{{- end -}}
{{- end -}}

{{- define "cinebook-lib.labels" -}}
helm.sh/chart: {{ printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" | trunc 63 | trimSuffix "-" }}
{{ include "cinebook-lib.selectorLabels" . }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
app.kubernetes.io/part-of: cinebook
{{- end -}}

{{- define "cinebook-lib.selectorLabels" -}}
app.kubernetes.io/name: {{ include "cinebook-lib.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end -}}

{{- define "cinebook-lib.image" -}}
{{- $registry := .Values.global.imageRegistry | default "<ACCOUNT_ID>.dkr.ecr.ap-south-1.amazonaws.com" -}}
{{- $repo := .Values.image.repository | default (printf "cinebook/%s" (include "cinebook-lib.name" .)) -}}
{{- $tag := .Values.image.tag | default (.Values.global.imageTag | default "latest") -}}
{{- printf "%s/%s:%s" $registry $repo $tag -}}
{{- end -}}
