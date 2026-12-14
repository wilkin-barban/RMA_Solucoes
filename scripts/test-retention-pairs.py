#!/usr/bin/env python3
"""Pure and CLI-validation tests; no real Docker daemon."""
import contextlib
import fcntl
import os
import tempfile
import importlib.util
import io
import json
from pathlib import Path
import subprocess
import unittest
from unittest.mock import patch

SPEC = importlib.util.spec_from_file_location("retention", Path(__file__).with_name("report-retention-pairs.py"))
REPORT = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(REPORT)


def image(n):
    return "sha256:" + str(n) * 64


def rows(api=1, web=2, health="healthy", overlay=True):
    return "\n".join("\t".join(("/rma-solucoes-"+s, str(i)*64, image(i),
                               "rma_solucoes", s, "running", health,
                               "base.yml,edge.yml" if overlay else "base.yml"))
                     for s, i in (("api", api), ("web", web)))


def history(entries):
    return "\n".join("\t".join((f"rma_solucoes-{s}", t, image(i))) for t, a, w in entries
                     for s, i in (("api", a), ("web", w)) if i is not None)


class Pairs(unittest.TestCase):
    def test_keeps_distinct_pairs_not_latest_or_duplicate_names(self):
        cur = REPORT.current(rows())
        refs = REPORT.tags(history([
            ("latest", 1, 2), ("20261208T180000Z", 1, 2), ("20261208T170000Z", 3, 4),
            ("20261208T160000Z", 3, 4), ("20261208T150000Z", 5, None),
            ("20261208T140000Z", 5, 6), ("20261208T130000Z", 7, 8), ("20261208T120000Z", 8, 9),
            ("sentinel-external", 3, 4), ("20260230T120000Z", 5, 6),
        ]))
        r = REPORT.build_report(cur, refs)
        self.assertEqual(r["current_pair_dated_tags"], ["20261208T180000Z"])
        self.assertEqual([p["utc_tag"] for p in r["previous_observed_pairs"]],
                         ["20261208T170000Z", "20261208T140000Z", "20261208T130000Z"])
        self.assertEqual(r["incomplete_dated_tags"], ["20261208T150000Z"])
        self.assertEqual(r["older_pairs_for_review_only"][0]["utc_tag"], "20261208T120000Z")
        self.assertIn("rma_solucoes-api:sentinel-external", r["non_policy_tags_preserved"])
        self.assertFalse(r["rollback_rehearsal_verified"])
        self.assertFalse(r["deletion_enabled"])

    def test_stops_on_wrong_project(self):
        with self.assertRaises(ValueError):
            REPORT.current(rows().replace("rma_solucoes", "wrong", 1))

    def test_stops_on_incomplete_or_unhealthy_pair(self):
        for data in (rows().splitlines()[0], rows(health="unhealthy")):
            with self.assertRaises(ValueError):
                REPORT.current(data)

    def test_stops_on_mismatched_compose_files(self):
        with self.assertRaises(ValueError):
            REPORT.current(rows().replace("base.yml,edge.yml", "base.yml", 1))

    def test_stops_on_conflicting_image_reference(self):
        r = "rma_solucoes-api\tlatest\t"
        with self.assertRaises(ValueError):
            REPORT.tags(r + image(1) + "\n" + r + image(2))

    def cli(self, responses):
        with patch.object(REPORT, "docker", side_effect=responses) as docker, \
             patch.object(REPORT.sys, "argv", ["report-retention-pairs.py"]), \
             contextlib.redirect_stdout(io.StringIO()) as out, \
             contextlib.redirect_stderr(io.StringIO()):
            status = REPORT.main()
        return status, out.getvalue(), docker.call_args_list

    def test_drift_does_not_publish_partial_report(self):
        for responses in ([rows(), "", rows(3, 2)],
                          [rows(), "", rows(), history([("latest", 1, 2)])]):
            status, out, _ = self.cli(responses)
            self.assertEqual(status, 1)
            self.assertEqual(out, "")

    def test_command_timeout_does_not_publish_report(self):
        status, out, _ = self.cli([subprocess.TimeoutExpired("docker", 1)])
        self.assertEqual((status, out), (1, ""))

    def test_only_read_only_docker_commands_and_no_apply_cli(self):
        status, out, calls = self.cli([rows(), "", rows(), ""])
        self.assertEqual(status, 0)
        self.assertFalse(json.loads(out)["deletion_enabled"])
        self.assertEqual([c.args[0] for c in calls], ["inspect", "image", "inspect", "image"])
        self.assertTrue(all(c.args[1] == "ls" for c in calls if c.args[0] == "image"))
        with patch.object(REPORT.sys, "argv", ["report", "--apply"]), \
             contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit) as e:
            REPORT.main()
        self.assertEqual(e.exception.code, 2)



class DeployPilot(unittest.TestCase):
    def test_opt_in_is_locked_and_reports_before_and_after(self):
        deploy = Path(__file__).resolve().with_name("deploy.sh")
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            lock = root / "lock"
            lock.mkdir(mode=0o700)
            fake = root / "docker"
            fake.write_text(
                "#!/usr/bin/env python3\n"
                "import os,sys\n"
                "a=sys.argv[1:]\n"
                "with open(os.environ['TEST_DOCKER_LOG'],'a') as f: f.write(' '.join(a)+'\\n')\n"
                "if a[0]=='inspect': print(os.environ['TEST_ROWS'] if len(a)==5 else 'healthy')\n"
                "elif a[:2]==['image','ls']: print(os.environ['TEST_TAGS'])\n"
                "elif a[0]=='compose' or a[:2]==['image','tag'] or a[0]=='exec': pass\n"
                "else: sys.exit(97)\n"
            )
            fake.chmod(0o700)
            env_file = root / "fake.env"
            env_file.write_text("JWT_SECRET=fixture-only\n")
            env_file.chmod(0o600)
            log = root / "docker.log"
            env = dict(os.environ, PATH=f"{root}:{os.environ['PATH']}",
                       RMA_ENV_FILE=str(env_file), RMA_PRUNE_SCRIPT="/bin/true",
                       RMA_PAIRED_REPORT="1", RMA_EDGE="0", RMA_DRY_RUN="0",
                       RMA_RETENTION_STATE_DIR=str(lock), RMA_REPORT_TIMEOUT="5",
                       TEST_DOCKER_LOG=str(log), TEST_ROWS=rows(),
                       TEST_TAGS=history([("20261208T180000Z", 1, 2)]))
            with (lock / "deploy.lock").open("a") as guard:
                fcntl.flock(guard, fcntl.LOCK_EX | fcntl.LOCK_NB)
                blocked = subprocess.run(["bash", str(deploy)], env=env, capture_output=True, text=True, timeout=10)
                self.assertNotEqual(blocked.returncode, 0)
                self.assertIn("another RMA pilot deployment", blocked.stderr)
                self.assertFalse(log.exists())
            finished = subprocess.run(["bash", str(deploy)], env=env, capture_output=True, text=True, timeout=40)
            self.assertEqual(finished.returncode, 0, finished.stderr)
            self.assertIn('"phase": "before"', finished.stdout)
            self.assertIn('"phase": "after"', finished.stdout)
            calls = log.read_text().splitlines()
            build = next(i for i, c in enumerate(calls) if c.startswith("compose") and c.endswith("build"))
            up = next(i for i, c in enumerate(calls) if c.startswith("compose") and c.endswith("up -d"))
            reads = [i for i,c in enumerate(calls) if c.startswith("image ls")]
            self.assertEqual(len(reads), 4)
            self.assertLess(reads[1], build)
            self.assertLess(up, reads[2])
            self.assertFalse(any(" prune" in c or c.startswith("image rm") for c in calls))



if __name__ == "__main__":
    unittest.main()
