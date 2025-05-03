import logging
import sys
import os
from typing import Optional

def get_logger(name: Optional[str] = None) -> logging.Logger:
    base_logger_name = 'main-logger'
    logger_name = f"{base_logger_name}.{name}" if name else base_logger_name
    logger = logging.getLogger(logger_name)
    if not getattr(logger, '_is_configured', False):
        # Get log level from environment
        log_level_str = os.getenv('LOG_LEVEL', 'INFO').upper()
        log_level = getattr(logging, log_level_str, logging.INFO)
        logger.setLevel(log_level)
        # Console handler
        console_handler = logging.StreamHandler(sys.stdout)
        console_handler.setLevel(log_level)
        console_format = logging.Formatter('\n%(asctime)s [%(levelname)s] %(message)s')
        console_handler.setFormatter(console_format)
        # File handler
        file_handler = logging.FileHandler('kokoro.log', encoding='utf-8')
        file_handler.setLevel(logging.DEBUG)
        file_format = logging.Formatter('%(asctime)s [%(levelname)s] [%(name)s.%(funcName)s:%(lineno)d] %(message)s')
        file_handler.setFormatter(file_format)
        # Add handlers if not already present
        if not logger.hasHandlers():
            logger.addHandler(console_handler)
            logger.addHandler(file_handler)
        logger._is_configured = True
        logger.debug(f"Logger '{logger_name}' initialized with level {logging.getLevelName(log_level)}")
    return logger 