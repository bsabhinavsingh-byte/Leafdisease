"""
utils/logger.py
===============
One place to configure logging so our print statements stopped fighting each
other. Colours are ANSI and are disabled automatically when output is piped,
because a log file full of escape codes is unreadable.
"""

from __future__ import annotations

import logging
import sys

_COLOURS = {
    "DEBUG": "\033[90m",
    "INFO": "\033[36m",
    "WARNING": "\033[33m",
    "ERROR": "\033[31m",
    "CRITICAL": "\033[1;31m",
}
_RESET = "\033[0m"


class _Formatter(logging.Formatter):
    def __init__(self, colour: bool):
        super().__init__("%(asctime)s  %(levelname)-8s %(name)-18s %(message)s", "%H:%M:%S")
        self.colour = colour

    def format(self, record: logging.LogRecord) -> str:
        text = super().format(record)
        if self.colour:
            return f"{_COLOURS.get(record.levelname, '')}{text}{_RESET}"
        return text


def get_logger(name: str = "krishinetra", level: int = logging.INFO) -> logging.Logger:
    log = logging.getLogger(name)
    if log.handlers:                      # already configured - don't stack handlers
        return log
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(_Formatter(colour=sys.stdout.isatty()))
    log.addHandler(handler)
    log.setLevel(level)
    log.propagate = False
    return log
