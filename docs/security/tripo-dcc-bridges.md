# Tripo DCC bridges: a security hole (for Tripo)

Written on 2026-10-26 from reading the plugins' source code (the "DCC bridge" downloads from Tripo's site, saved in the user's Downloads folder on 2026-10-25). Nothing was installed or run, and no attack was tried. The studio doesn't use the bridges: models come straight from Tripo's API (the plan: "Tripo DCC bridges ... I'm not installing them").

The text below the line is written so the user can forward it to Tripo as it stands.

---

**Subject: Security issue in the Tripo DCC bridge plugins (Blender 1.0.34, Godot 1.0.1, Unity)**

Summary: each bridge plugin runs a WebSocket server on 127.0.0.1 that accepts any connection, with no authentication and no Origin check, and saves each received model file under a path built from the sender's own `fileId`, `fileName` and `fileType` values without cleaning them. Any program running on the same computer can therefore write a file with content of its choosing to any location the user's account can write to, such as a macOS LaunchAgent or a shell start-up file, which leads to running code as the user. Browsers generally let web pages open WebSocket connections to 127.0.0.1, and the servers don't check where a connection comes from, so a web page may be able to do the same; we didn't test that.

Details, as read in the source:

- **Blender bridge 1.0.34 (port 60600).** `core/ws_server.py` starts the server with `serve(self.handle, "127.0.0.1", 60600, max_size=None)`: no `origins` check, no message size limit. A file transfer (`_handle_file_transfer_blob`) doesn't require the handshake, and the handshake accepts any client anyway. When a transfer completes, `temp_filename = f"{file_id}.{file_type}"` goes to `ModelCacheManager.save_file` in `core/model_loader.py`, which writes `Path(bpy.app.tempdir) / filename`. Python's pathlib drops the base folder when the name is absolute and keeps `../` segments, so the sender chooses the destination (for example a `fileId` of `/Users/NAME/` with a `fileType` of `zshrc` gives `/Users/NAME/.zshrc`). The file is deleted only after a successful import, so it stays when the import fails.
- **Godot bridge 1.0.1 (port 60650).** `importing/model_importer.gd` builds `TEMP_DIR.path_join(file_id)` and `temp_path.path_join(file_name + ext)` from the sender's values, and extracts ZIP entries with `extract_path.path_join(entry)` without rejecting absolute names or `..` (a "zip slip").
- **Unity bridge (port 60610).** `Editor/ModelImporter.cs` builds `Path.Combine(Application.temporaryCachePath, fileId)` and `Path.Combine(tempPath, fileName + extension)`, then calls `File.WriteAllBytes`. `Path.Combine` returns the second path whenever it is absolute.
- **Unreal bridge:** not examined.

Suggested fixes:

1. Require a per-session secret: the plugin generates a random token, and the Tripo client must present it in the handshake before anything else is accepted.
2. Check the `Origin` header and refuse browser origins other than Tripo's own.
3. Never build a path from what the sender supplies: name temporary files with a random ID the plugin generates, accept only known extensions (glb, gltf, fbx, obj, zip), and reject ZIP entries that are absolute or contain `..`.
4. Limit message and file sizes, and delete temporary files after failed imports too.
