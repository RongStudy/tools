// Package web serves the existing /tools/ Web build and its generated route entries.
package web

import (
	"io/fs"
	"mime"
	"net/http"
	"path"
	"regexp"
	"strconv"
	"strings"
)

// Vite's generated asset names end in an eight-character content hash.
var hashedAsset = regexp.MustCompile(`^assets/.+-[A-Za-z0-9_-]{8}\.[^.]+$`)

type gzipResponse struct{ http.ResponseWriter }

func (w gzipResponse) WriteHeader(status int) {
	if status == http.StatusOK {
		w.Header().Set("Content-Encoding", "gzip")
		w.Header().Set("Accept-Ranges", "none")
	}
	w.ResponseWriter.WriteHeader(status)
}

// Missing identity quality defaults to 1, except when explicitly excluded by *.
func encodingQualities(header string) (gzip, identity float64) {
	qualities := make(map[string]float64)
	for _, value := range strings.Split(header, ",") {
		parts := strings.Split(value, ";")
		encoding := strings.ToLower(strings.TrimSpace(parts[0]))
		quality := 1.0
		for _, parameter := range parts[1:] {
			key, raw, ok := strings.Cut(strings.TrimSpace(parameter), "=")
			if ok && strings.EqualFold(key, "q") {
				parsed, err := strconv.ParseFloat(strings.TrimSpace(raw), 64)
				if err != nil || !(parsed >= 0 && parsed <= 1) {
					quality = 0
				} else {
					quality = parsed
				}
			}
		}
		qualities[encoding] = max(quality, qualities[encoding])
	}
	if quality, exists := qualities["gzip"]; exists {
		gzip = quality
	} else {
		gzip = qualities["*"]
	}
	if quality, exists := qualities["identity"]; exists {
		identity = quality
	} else if quality, exists := qualities["*"]; !exists || quality > 0 {
		identity = 1
	}
	return
}

// NewHandler serves only embedded files. Direct tool links use Vite's generated
// <route>/index.html entries, just as on GitHub Pages; missing assets stay 404.
func NewHandler(files fs.FS) http.Handler {
	site := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		name := strings.TrimPrefix(path.Clean(r.URL.Path), "/")
		if name == "" {
			name = "."
		}
		for segment := range strings.SplitSeq(name, "/") {
			if segment != "." && strings.HasPrefix(segment, ".") {
				http.NotFound(w, r)
				return
			}
		}
		info, err := fs.Stat(files, name)
		if err == nil && info.IsDir() {
			// Serve route entries directly so BrowserRouter URLs stay canonical.
			name = path.Join(name, "index.html")
			info, err = fs.Stat(files, name)
		}
		if err != nil || info.IsDir() {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		cacheControl := "no-cache"
		if hashedAsset.MatchString(name) {
			cacheControl = "public, max-age=31536000, immutable"
		}
		w.Header().Set("Cache-Control", cacheControl)
		w.Header().Add("Vary", "Accept-Encoding")
		gzip, identity := encodingQualities(strings.Join(r.Header.Values("Accept-Encoding"), ","))
		if gzip > 0 && gzip >= identity {
			compressed := path.Join(".gzip", name)
			if compressedInfo, err := fs.Stat(files, compressed); err == nil && !compressedInfo.IsDir() {
				// Serve the full gzip representation even when a client asks for a range.
				// ServeFileFS's multipart wrapper would otherwise carry our gzip header.
				if r.Header.Get("Range") != "" {
					r = r.Clone(r.Context())
					r.Header.Del("Range")
				}
				contentType := mime.TypeByExtension(path.Ext(name))
				if contentType == "" {
					contentType = "application/octet-stream"
				}
				w.Header().Set("Content-Type", contentType)
				http.ServeFileFS(gzipResponse{w}, r, files, compressed)
				return
			}
		}
		if identity == 0 {
			w.Header().Del("Cache-Control")
			http.Error(w, "No acceptable content encoding", http.StatusNotAcceptable)
			return
		}
		http.ServeFileFS(w, r, files, name)
	})

	mux := http.NewServeMux()
	mux.HandleFunc("GET /{$}", func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, "/tools/", http.StatusTemporaryRedirect)
	})
	mux.Handle("GET /tools/", http.StripPrefix("/tools", site))
	return mux
}
