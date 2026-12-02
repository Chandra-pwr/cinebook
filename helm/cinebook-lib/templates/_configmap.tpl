{{- define "cinebook-lib.configmap" -}}
{{- if and .Values.configMap .Values.configMap.enabled -}}
apiVersion: v1
kind: ConfigMap
metadata:
  name: {{ include "cinebook-lib.fullname" . }}
  labels:
    {{- include "cinebook-lib.labels" . | nindent 4 }}
data:
  {{- range $key, $val := .Values.configMap.data }}
  {{ $key }}: {{ $val | quote }}
  {{- end }}
{{- end -}}
{{- end -}}
