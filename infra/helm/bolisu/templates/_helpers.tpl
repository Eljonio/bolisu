{{- define "bolisu.labels" -}}
app.kubernetes.io/part-of: bolisu
app.kubernetes.io/instance: {{ .root.Release.Name }}
app.kubernetes.io/name: {{ .name }}
{{- end }}
{{- define "bolisu.image" -}}
{{- with .root.Values.image.registry }}{{ . }}/{{ end }}bolisu-{{ .name }}:{{ .root.Values.image.tag }}
{{- end }}
{{- define "bolisu.podSecurity" -}}
automountServiceAccountToken: false
securityContext:
  runAsNonRoot: true
  seccompProfile: { type: RuntimeDefault }
{{- end }}
{{- define "bolisu.containerSecurity" -}}
securityContext:
  allowPrivilegeEscalation: false
  readOnlyRootFilesystem: true
  capabilities: { drop: [ALL] }
{{- end }}
