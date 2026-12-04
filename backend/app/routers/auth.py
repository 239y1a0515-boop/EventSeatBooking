from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import models, schemas, auth
from app.database import get_db

router = APIRouter(prefix="/auth", tags=["auth"])


def _register(
    payload: schemas.UserCreate, db: Session, role: str = "user"
) -> models.User:
    email = str(payload.email).lower()
    existing = db.query(models.User).filter(func.lower(models.User.email) == email).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")

    user = models.User(
        name=payload.name,
        email=email,
        hashed_password=auth.hash_password(payload.password),
        role=role,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=400, detail="Email already registered")
    db.refresh(user)
    return user


def _login(
    form_data: OAuth2PasswordRequestForm, db: Session, organiser_only: bool = False
) -> schemas.Token:
    user = (
        db.query(models.User)
        .filter(func.lower(models.User.email) == form_data.username.strip().lower())
        .first()
    )
    if not user or not auth.verify_password(form_data.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Incorrect email or password")
    if organiser_only and user.role != "organiser" and not user.is_admin:
        raise HTTPException(status_code=403, detail="Organiser account required")

    token = auth.create_access_token({"sub": str(user.id)})
    return schemas.Token(access_token=token)


@router.post("/register", response_model=schemas.UserOut, status_code=status.HTTP_201_CREATED)
def register(payload: schemas.UserCreate, db: Session = Depends(get_db)):
    return _register(payload, db)


@router.post(
    "/organiser/register",
    response_model=schemas.UserOut,
    status_code=status.HTTP_201_CREATED,
)
def register_organiser(payload: schemas.UserCreate, db: Session = Depends(get_db)):
    return _register(payload, db, role="organiser")


@router.post("/login", response_model=schemas.Token)
def login(form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    return _login(form_data, db)


@router.post("/organiser/login", response_model=schemas.Token)
def login_organiser(
    form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)
):
    return _login(form_data, db, organiser_only=True)


@router.get("/me", response_model=schemas.UserOut)
def me(current_user: models.User = Depends(auth.get_current_user)):
    return current_user
