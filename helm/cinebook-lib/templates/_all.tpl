{{- define "cinebook-lib.all" -}}
{{- include "cinebook-lib.deployment" . }}
---
{{- include "cinebook-lib.service" . }}
{{- if and .Values.autoscaling .Values.autoscaling.enabled }}
---
{{- include "cinebook-lib.hpa" . }}
{{- end }}
{{- if and .Values.configMap .Values.configMap.enabled }}
---
{{- include "cinebook-lib.configmap" . }}
{{- end }}
{{- if and .Values.serviceMonitor .Values.serviceMonitor.enabled }}
---
{{- include "cinebook-lib.servicemonitor" . }}
{{- end }}
{{- end -}}
