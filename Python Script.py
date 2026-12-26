import os
import shutil
import json
import re
import subprocess

base_dir = r"D:\RichLauncher_Base_130"
recovered_dir = r"D:\RichLauncher-1.5.0"
conv_file = r"D:\Claude_Export\conversations.json"

# 1. Копируем все 73 восстановленных файла от 1.5.0 поверх базы 1.3.0
copied = 0
for root, dirs, files in os.walk(recovered_dir):
    for file in files:
        if file == "RECONSTRUCTION_REPORT.md":
            continue
        src_path = os.path.join(root, file)
        rel_path = os.path.relpath(src_path, recovered_dir)
        dst_path = os.path.join(base_dir, rel_path)
        os.makedirs(os.path.dirname(dst_path), exist_ok=True)
        shutil.copy2(src_path, dst_path)
        copied += 1

print(f"1. Скопировано восстановленных файлов поверх базы: {copied}")

# 2. Применяем пропущенные edit_block из conversations.json
if os.path.exists(conv_file):
    with open(conv_file, "r", encoding="utf-8") as f:
        convs = json.load(f)
    convs.sort(key=lambda c: c.get("updated_at", ""))
    applied_edits = 0
    for conv in convs:
        name = conv.get("name", "").lower()
        if "rich" not in name and "launcher" not in name and "лаунчер" not in name:
            continue
        msgs = sorted(conv.get("chat_messages", []), key=lambda m: m.get("created_at", ""))
        for msg in msgs:
            for block in msg.get("content", []):
                if block.get("type") == "tool_use" and "edit_block" in block.get("name", ""):
                    inp = block.get("input", {})
                    path = inp.get("path", "")
                    old_s = inp.get("old_string", "") or inp.get("old_str", "")
                    new_s = inp.get("new_string", "") or inp.get("new_str", "")
                    if not path or not old_s:
                        continue
                    clean_rel = re.sub(r'^[a-zA-Z]:[\\/]', '', path).replace('\\', '/')
                    if "RichLauncher" in clean_rel:
                        parts = clean_rel.split('/', 1)
                        if len(parts) > 1:
                            clean_rel = parts[1]
                    target_file = os.path.join(base_dir, clean_rel)
                    if os.path.exists(target_file):
                        with open(target_file, "r", encoding="utf-8", errors="ignore") as tf:
                            text = tf.read()
                        if old_s in text:
                            text = text.replace(old_s, new_s, 1)
                            with open(target_file, "w", encoding="utf-8") as tf:
                                tf.write(text)
                            applied_edits += 1
    print(f"2. Применено точечных правок edit_block: {applied_edits}")

# 3. Запускаем все сохранившиеся патч-скрипты tools\patch-*.py
tools_dir = os.path.join(base_dir, "tools")
if os.path.exists(tools_dir):
    for script in sorted(os.listdir(tools_dir)):
        if script.startswith("patch-") and script.endswith(".py"):
            print(f"3. Запускаем патч: {script}...")
            subprocess.run(["python", os.path.join(tools_dir, script)], cwd=base_dir)

print("Готово! Теперь выполните npm install и npm start в папке D:\\RichLauncher_150_Full")
